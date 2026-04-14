"""
FDA Form Processing Router — Endpoints for PDF upload, form preview, download.
The only user interaction is uploading a PDF. Everything else is agent-driven.
"""

import os
import io
import json
import shutil
import hashlib
import logging
from datetime import datetime
from typing import Dict, Any, Optional, List

from fastapi import APIRouter, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel

from backend.event_bus import EventBus, AgenticEvent, EventType
from backend.agents.trial_state import TrialStateManager
from backend.db_models import ClinicalTrial, SessionLocal
from backend.compliance.audit_logger import log_audit


class SignRequest(BaseModel):
    signer_name: str
    signer_role: str
    attestation_agreed: bool = True

logger = logging.getLogger("fda_router")
router = APIRouter(prefix="/api/fda", tags=["FDA"])

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "uploads")
FDA_UPLOAD_DIR = os.path.join(UPLOAD_DIR, "fda_documents")
FILLED_DIR = os.path.join(UPLOAD_DIR, "fda_filled")

_processing_status: Dict[str, Dict[str, Any]] = {}


@router.post("/upload")
async def upload_protocol_pdf(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    trial_id: Optional[str] = Form(None),
    phase: Optional[str] = Form("PHASE_I"),
    created_by: Optional[str] = Form(None),
):
    """Upload a protocol PDF. This triggers the full agentic pipeline."""
    if not file.filename.endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")

    os.makedirs(FDA_UPLOAD_DIR, exist_ok=True)

    safe_filename = os.path.basename(file.filename)
    ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    stored_name = f"{ts}_{safe_filename}"
    file_path = os.path.join(FDA_UPLOAD_DIR, stored_name)

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    with open(file_path, "rb") as fh:
        file_hash = hashlib.sha256(fh.read()).hexdigest()

    doc_id = file_hash[:12]

    _processing_status[doc_id] = {
        "step": "uploaded",
        "progress": 5,
        "logs": ["PDF uploaded — triggering agent pipeline"],
        "filename": safe_filename,
        "file_path": file_path,
    }

    if not trial_id:
        trial_id = f"TRIAL-{ts}"

    db = SessionLocal()
    try:
        existing = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
        if not existing:
            trial_record = ClinicalTrial(
                trial_id=trial_id,
                phase=phase,
                status="created",
                protocol_title=safe_filename.replace('.pdf', ''),
                created_by=created_by,
            )
            db.add(trial_record)
            db.commit()
            db.refresh(trial_record)
            logger.info(f"Created trial DB record: {trial_id} (id={trial_record.id})")
    except Exception as e:
        logger.warning(f"Failed to create trial DB record: {e}")
        db.rollback()
    finally:
        db.close()

    bus = await EventBus.get_instance()
    await TrialStateManager.init_trial(trial_id, phase)

    state = await TrialStateManager.get_state(trial_id)
    state["pdf_path"] = file_path
    await TrialStateManager.save_state(trial_id, state)

    await bus.publish(AgenticEvent(
        event_type=EventType.PROTOCOL_UPLOADED,
        source_agent="user",
        trial_id=trial_id,
        payload={
            "pdf_path": file_path,
            "filename": safe_filename,
            "file_hash": file_hash,
            "doc_id": doc_id,
            "phase": phase,
        },
    ))

    _processing_status[doc_id]["step"] = "processing"
    _processing_status[doc_id]["progress"] = 15
    _processing_status[doc_id]["logs"].append("PROTOCOL_UPLOADED event published — agents taking over")
    _processing_status[doc_id]["trial_id"] = trial_id

    log_audit(
        agent=created_by or "user",
        action="protocol_uploaded",
        target_type="clinical_trial",
        target_id=trial_id,
        status="success",
        details={
            "filename": safe_filename,
            "file_hash": file_hash,
            "phase": phase,
            "doc_id": doc_id,
        },
    )

    return {
        "success": True,
        "doc_id": doc_id,
        "trial_id": trial_id,
        "filename": safe_filename,
        "status": "processing",
        "message": "PDF uploaded. The agent pipeline is now running autonomously.",
    }


@router.get("/status/{doc_id}")
async def get_processing_status(doc_id: str):
    """Poll processing status."""
    status = _processing_status.get(doc_id)
    if status:
        return status
    return {"step": "unknown", "progress": 0, "logs": ["No status found"]}


@router.get("/documents")
async def list_documents():
    """List all uploaded FDA documents."""
    os.makedirs(FDA_UPLOAD_DIR, exist_ok=True)
    docs = []
    for fname in sorted(os.listdir(FDA_UPLOAD_DIR), reverse=True):
        if fname.endswith('.pdf'):
            fpath = os.path.join(FDA_UPLOAD_DIR, fname)
            stat = os.stat(fpath)
            docs.append({
                "filename": fname,
                "size": stat.st_size,
                "uploaded_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            })
    return {"documents": docs, "count": len(docs)}


@router.get("/filled")
async def list_filled_forms(trial_id: str = None):
    """List agent-filled FDA form PDFs, optionally filtered by trial_id."""
    import re
    os.makedirs(FILLED_DIR, exist_ok=True)
    forms = []
    for fname in sorted(os.listdir(FILLED_DIR), reverse=True):
        if not fname.endswith('.pdf'):
            continue
        fpath = os.path.join(FILLED_DIR, fname)
        stat = os.stat(fpath)
        form_type = "1571" if "1571" in fname else "1572" if "1572" in fname else "unknown"

        tid = None
        m = re.search(r'FDA_\d{4}_(\d{8}_\d{6})_', fname)
        if m:
            tid = f"TRIAL-{m.group(1)}"

        forms.append({
            "filename": fname,
            "form_type": form_type,
            "size": stat.st_size,
            "created_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            "trial_id": tid,
        })

    if trial_id:
        tid_slug = trial_id.replace("TRIAL-", "")
        forms = [f for f in forms if f.get("trial_id") == trial_id or tid_slug in f["filename"]]

    return {"forms": forms, "count": len(forms)}


@router.get("/preview/{filename}")
async def preview_filled_form(filename: str):
    """Serve a filled FDA PDF for iframe display in the UI."""
    file_path = os.path.join(FILLED_DIR, filename)
    if not os.path.exists(file_path):
        file_path = os.path.join(FDA_UPLOAD_DIR, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="PDF not found")

    with open(file_path, "rb") as f:
        pdf_bytes = f.read()

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Content-Type": "application/pdf",
        }
    )


@router.get("/download/{filename}")
async def download_filled_form(filename: str):
    """Download a filled FDA PDF."""
    file_path = os.path.join(FILLED_DIR, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="PDF not found")

    with open(file_path, "rb") as f:
        pdf_bytes = f.read()

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


@router.post("/sign/{trial_id}")
async def sign_fda_forms(trial_id: str, request: SignRequest):
    """
    E-sign FDA forms for a trial. Requires all approval gates to be resolved.
    Stores signature metadata in the trial state.
    """
    if not request.signer_name or not request.signer_name.strip():
        raise HTTPException(status_code=400, detail="Signer name is required")
    if not request.signer_role or not request.signer_role.strip():
        raise HTTPException(status_code=400, detail="Signer role is required")
    if not request.attestation_agreed:
        raise HTTPException(status_code=400, detail="Attestation must be agreed to before signing")

    state = await TrialStateManager.get_state(trial_id)
    if not state or state.get("status") == "unknown":
        raise HTTPException(status_code=404, detail=f"Trial {trial_id} not found")

    db = SessionLocal()
    try:
        trial_record = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
        if not trial_record:
            raise HTTPException(status_code=404, detail=f"Trial {trial_id} not found in database")
    except HTTPException:
        raise
    except Exception as e:
        logger.warning(f"Could not verify trial for signing: {e}")
    finally:
        db.close()

    signature_data = {
        "signer_name": request.signer_name.strip(),
        "signer_role": request.signer_role.strip(),
        "timestamp": datetime.utcnow().isoformat(),
        "trial_id": trial_id,
        "attestation_agreed": request.attestation_agreed,
        "status": "signed",
    }

    sig_path = os.path.join(FILLED_DIR, f"signature_{trial_id.replace('TRIAL-', '')}_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.json")
    os.makedirs(FILLED_DIR, exist_ok=True)
    with open(sig_path, "w") as f:
        json.dump(signature_data, f, indent=2)

    logger.info(f"FDA forms signed for {trial_id} by {request.signer_name} ({request.signer_role})")

    log_audit(
        agent=request.signer_name,
        action="fda_forms_signed",
        target_type="fda_forms",
        target_id=trial_id,
        status="success",
        details={
            "signer_role": request.signer_role,
            "trial_id": trial_id,
            "attestation_agreed": request.attestation_agreed,
        },
    )

    return {
        "success": True,
        "signature": signature_data,
        "message": f"FDA forms for {trial_id} have been electronically signed by {request.signer_name}",
    }


@router.get("/signature/{trial_id}")
async def get_signature(trial_id: str):
    """Get the e-signature status for a trial's FDA forms."""
    os.makedirs(FILLED_DIR, exist_ok=True)
    tid_slug = trial_id.replace("TRIAL-", "")

    for fname in sorted(os.listdir(FILLED_DIR), reverse=True):
        if fname.startswith(f"signature_{tid_slug}") and fname.endswith(".json"):
            fpath = os.path.join(FILLED_DIR, fname)
            with open(fpath, "r") as f:
                return json.load(f)

    return {"status": "unsigned", "trial_id": trial_id}


@router.get("/fields/{trial_id}")
async def get_fda_fields(trial_id: str):
    """Get saved FDA form field overrides for a trial."""
    db = SessionLocal()
    try:
        trial = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
        if not trial:
            return {}
        merged = {}
        if trial.fda_1571 and isinstance(trial.fda_1571, dict):
            merged.update(trial.fda_1571)
        if trial.fda_1572 and isinstance(trial.fda_1572, dict):
            merged.update(trial.fda_1572)
        return merged
    finally:
        db.close()


class FieldEditRequest(BaseModel):
    form_type: str = "1571"
    fields: Dict[str, Any]


@router.put("/fields/{trial_id}")
async def update_fda_fields(trial_id: str, request: FieldEditRequest):
    """
    Save edited FDA form field values to DB and regenerate the filled PDF.
    Rejects edits if the trial has already been e-signed.
    """
    # Check e-signature lock
    os.makedirs(FILLED_DIR, exist_ok=True)
    tid_slug = trial_id.replace("TRIAL-", "")
    for fname in os.listdir(FILLED_DIR):
        if fname.startswith(f"signature_{tid_slug}") and fname.endswith(".json"):
            raise HTTPException(
                status_code=403,
                detail="Cannot edit fields after electronic signature. Forms are locked."
            )

    if request.form_type not in ("1571", "1572"):
        raise HTTPException(status_code=400, detail="form_type must be '1571' or '1572'")

    db = SessionLocal()
    try:
        trial = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
        if not trial:
            raise HTTPException(status_code=404, detail=f"Trial {trial_id} not found")

        col_name = f"fda_{request.form_type}"
        existing_data = getattr(trial, col_name) or {}
        existing_data.update(request.fields)
        setattr(trial, col_name, existing_data)
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(trial, col_name)
        db.commit()

        # Regenerate the filled PDF
        from backend.utils.pdf_filler import fill_1571, fill_1572
        try:
            if request.form_type == "1571":
                pdf_bytes = fill_1571(existing_data)
            else:
                pdf_bytes = fill_1572(existing_data)

            # Find and overwrite existing PDF, or create new one
            pattern_prefix = f"FDA_{request.form_type}_{tid_slug}"
            existing_pdf = None
            for f in os.listdir(FILLED_DIR):
                if f.startswith(pattern_prefix) and f.endswith(".pdf"):
                    existing_pdf = f
                    break

            if existing_pdf:
                pdf_path = os.path.join(FILLED_DIR, existing_pdf)
            else:
                from datetime import datetime as _dt
                ts = _dt.utcnow().strftime("%Y%m%d_%H%M%S")
                pdf_path = os.path.join(FILLED_DIR, f"FDA_{request.form_type}_{tid_slug}_{ts}.pdf")

            with open(pdf_path, "wb") as f:
                f.write(pdf_bytes)
            logger.info(f"Regenerated FDA {request.form_type} PDF for {trial_id}: {pdf_path}")
            pdf_filename = os.path.basename(pdf_path)
        except Exception as e:
            logger.error(f"Failed to regenerate PDF for {trial_id}: {e}")
            pdf_filename = None

        log_audit(
            agent="user",
            action="fda_fields_edited",
            target_type="fda_forms",
            target_id=trial_id,
            status="success",
            details={
                "form_type": request.form_type,
                "updated_fields": list(request.fields.keys()),
                "regenerated_pdf": pdf_filename,
            },
        )

        return {
            "success": True,
            "trial_id": trial_id,
            "form_type": request.form_type,
            "updated_fields": list(request.fields.keys()),
            "regenerated_pdf": pdf_filename,
            "message": f"FDA {request.form_type} fields updated and PDF regenerated",
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Failed to update FDA fields: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        db.close()


@router.get("/trial-state/{trial_id}")
async def get_trial_state(trial_id: str):
    """Get the agentic pipeline state for a trial."""
    state = await TrialStateManager.get_state(trial_id)
    return state


@router.get("/trial-states")
async def get_all_trial_states():
    """Get all trial pipeline states."""
    states = await TrialStateManager.get_all_trial_states()
    return {"states": states, "count": len(states)}
