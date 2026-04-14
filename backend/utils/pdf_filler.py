"""
FDA PDF Form Filler
Fills official FDA Form 1571 (IND Application) and 1572 (Statement of Investigator)
AcroForm PDFs with extracted data. Full field mapping with proper address parsing,
complete checkbox coverage, and multi-site/lab/IRB continuation rows.
"""

import io
import os
import re
from typing import Dict, Any, Optional, List
from pathlib import Path

FORMS_DIR = Path(__file__).resolve().parent.parent.parent / "forms"
TEMPLATE_1571 = FORMS_DIR / "FDA-1571.pdf"
TEMPLATE_1572 = FORMS_DIR / "FDA-1572.pdf"

_US_STATES = {
    'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'fl', 'ga', 'hi', 'id',
    'il', 'in', 'ia', 'ks', 'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms',
    'mo', 'mt', 'ne', 'nv', 'nh', 'nj', 'nm', 'ny', 'nc', 'nd', 'oh', 'ok',
    'or', 'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va', 'wa', 'wv',
    'wi', 'wy', 'dc',
}


def _safe_str(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        return "; ".join(str(v).strip() for v in value if v)
    return str(value).strip()


def _looks_like_real_address(addr: str) -> bool:
    """Return False for LLM placeholder text, True for anything that might be a real address."""
    if not addr or not addr.strip():
        return False
    lower = addr.lower().strip()
    reject_starts = (
        'not ', 'please ', 'refer ', 'see ', 'address provided', 'provided by',
        'based on context', 'no address', 'no information',
    )
    if any(lower.startswith(p) for p in reject_starts):
        return False
    if lower in ('null', 'none', 'n/a', 'unknown', 'na', ''):
        return False
    if not re.search(r'[\d,]', addr) and len(addr.split()) <= 2:
        return False
    return True


def _detect_us(addr: str) -> bool:
    """Structurally detect whether an address is US-formatted."""
    lower = addr.lower()
    if re.search(r'\busa?\b|u\.s\.a?\.|united\s+states', lower):
        return True
    if re.search(r'\b\d{5}(?:-\d{4})?\b', addr):
        return True
    for st in _US_STATES:
        if re.search(rf'\b{st}\b\s*\d{{5}}', lower):
            return True
    return False


def _parse_us_address(addr: str) -> Dict[str, str]:
    """Parse a US-formatted address using usaddress library."""
    result = {"address1": "", "address2": "", "city": "", "state": "", "zipcode": "", "country": ""}
    try:
        import usaddress
        tagged, _ = usaddress.tag(addr)

        address1_parts = []
        for key in ["AddressNumber", "StreetNamePreDirectional", "StreetName",
                     "StreetNamePostType", "StreetNamePostDirectional", "SubaddressType",
                     "SubaddressIdentifier", "OccupancyType", "OccupancyIdentifier"]:
            if key in tagged:
                address1_parts.append(tagged[key])

        result["address1"] = " ".join(address1_parts) if address1_parts else addr
        result["city"] = tagged.get("PlaceName", "")
        result["state"] = tagged.get("StateName", "")
        result["zipcode"] = tagged.get("ZipCode", "")
        result["country"] = tagged.get("CountryName", "") or "US"
    except Exception:
        result["address1"] = addr
    return result


def _parse_international_address(addr: str) -> Dict[str, str]:
    """Parse non-US addresses using structural heuristics."""
    result = {"address1": "", "address2": "", "city": "", "state": "", "zipcode": "", "country": ""}

    parts = [p.strip() for p in addr.split(",")]
    parts = [p for p in parts if p]

    if not parts:
        result["address1"] = addr
        return result

    _NOT_COUNTRY = {
        'university', 'hospital', 'institute', 'center', 'centre', 'college',
        'school', 'department', 'laboratory', 'clinic', 'foundation', 'research',
        'medical', 'building', 'floor', 'suite', 'room', 'avenue', 'street',
        'road', 'drive', 'boulevard', 'lane', 'way', 'place',
    }

    def _try_extract_country(candidate: str) -> str:
        words = candidate.split()
        for w_count in range(1, min(3, len(words) + 1)):
            tail = " ".join(words[-w_count:])
            tail_words = {w.lower() for w in tail.split()}
            if (re.match(r'^[A-Za-z\u00C0-\u024F\s.\-]{2,30}$', tail)
                    and not re.search(r'\d', tail)
                    and not (tail_words & _NOT_COUNTRY)
                    and tail[0].isupper()):
                return tail
        return ""

    country = ""
    if len(parts) >= 2:
        found = _try_extract_country(parts[-1].strip())
        if found:
            remaining = parts[-1].strip()
            if remaining == found:
                parts = parts[:-1]
            else:
                parts[-1] = remaining[:remaining.lower().rfind(found.lower())].strip().rstrip(",").strip()
                if not parts[-1]:
                    parts = parts[:-1]
            country = found

    zipcode = ""
    for i, part in enumerate(parts):
        zip_match = re.search(r'(?:[A-Z]-?)?(\d{4,6}(?:-\d{3,4})?)\b', part)
        if zip_match:
            zipcode = zip_match.group(0)
            remaining = (part[:zip_match.start()] + " " + part[zip_match.end():]).strip().strip(",").strip()
            if remaining:
                parts[i] = remaining
            else:
                parts = parts[:i] + parts[i + 1:]
            break

    city = ""
    if len(parts) >= 2:
        potential_city = parts[-1].strip()
        if len(potential_city) > 1 and not re.match(r'^\d+$', potential_city):
            city = potential_city
            parts = parts[:-1]
    elif len(parts) == 1 and not country and not zipcode:
        result["address1"] = addr
        return result

    result["address1"] = ", ".join(parts) if parts else addr
    result["city"] = city
    result["zipcode"] = zipcode
    result["country"] = country

    return result


def _parse_address(address_str: Optional[str]) -> Dict[str, str]:
    """
    Best-effort parse of a single address string into components.
    Detects US vs international structurally and delegates accordingly.
    """
    result = {"address1": "", "address2": "", "city": "", "state": "", "zipcode": "", "country": ""}
    if not _looks_like_real_address(address_str):
        return result

    addr = address_str.strip()

    if _detect_us(addr):
        return _parse_us_address(addr)

    return _parse_international_address(addr)


def _clean_phase_str(phase_str: Optional[str]) -> str:
    """Strip cid artifacts and normalize phase string before checkbox logic."""
    if not phase_str:
        return ""
    cleaned = re.sub(r'\(cid:\d+\)', '', phase_str)
    return re.sub(r'\s+', ' ', cleaned).strip()


def _phase_to_checkboxes(phase_str: Optional[str]) -> Dict[str, bool]:
    flags = {
        "db_clin_inves_phases_1": False,
        "db_clin_inves_phases_2": False,
        "db_clin_inves_phases_3": False,
        "db_clin_inves_phases_4": False,
    }
    if not phase_str:
        return flags

    phase_lower = phase_str.lower().strip()
    if "1" in phase_lower:
        flags["db_clin_inves_phases_1"] = True
    if "2" in phase_lower:
        flags["db_clin_inves_phases_2"] = True
    if "3" in phase_lower:
        flags["db_clin_inves_phases_3"] = True
    if "4" in phase_lower or "iv" in phase_lower:
        flags["db_clin_inves_phases_4"] = True

    return flags


def _fill_pdf(template_path: Path, field_values: Dict[str, str],
              checkbox_values: Optional[Dict[str, bool]] = None) -> bytes:
    from PyPDF2 import PdfReader, PdfWriter
    from PyPDF2.generic import NameObject, BooleanObject, ArrayObject

    reader = PdfReader(str(template_path))
    writer = PdfWriter()
    writer.append_pages_from_reader(reader)

    if "/AcroForm" in reader.trailer["/Root"]:
        writer._root_object.update({
            NameObject("/AcroForm"): reader.trailer["/Root"]["/AcroForm"]
        })
    if "/AcroForm" in writer._root_object:
        acroform = writer._root_object["/AcroForm"]
        if hasattr(acroform, "get_object"):
            acroform = acroform.get_object()
        acroform[NameObject("/NeedAppearances")] = BooleanObject(True)

    text_fields = {k: v for k, v in field_values.items() if v}
    for page in writer.pages:
        writer.update_page_form_field_values(page, text_fields)

    if checkbox_values:
        for page in writer.pages:
            annots_obj = page.get("/Annots")
            if not annots_obj:
                continue
            annots = annots_obj.get_object() if hasattr(annots_obj, "get_object") else annots_obj
            if not isinstance(annots, (list, ArrayObject)):
                continue
            for annot_ref in annots:
                try:
                    annot = annot_ref.get_object() if hasattr(annot_ref, "get_object") else annot_ref
                    field_name = annot.get("/T")
                    if field_name and str(field_name) in checkbox_values:
                        if checkbox_values[str(field_name)]:
                            on_state = "/Yes"
                            ap = annot.get("/AP")
                            if ap:
                                ap_obj = ap.get_object() if hasattr(ap, "get_object") else ap
                                n_dict = ap_obj.get("/N")
                                if n_dict:
                                    n_obj = n_dict.get_object() if hasattr(n_dict, "get_object") else n_dict
                                    if hasattr(n_obj, "keys"):
                                        for key in n_obj.keys():
                                            if key != "/Off":
                                                on_state = key
                                                break
                            annot[NameObject("/V")] = NameObject(on_state)
                            annot[NameObject("/AS")] = NameObject(on_state)
                        else:
                            annot[NameObject("/V")] = NameObject("/Off")
                            annot[NameObject("/AS")] = NameObject("/Off")
                except Exception:
                    continue

    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def fill_1571(form_data: Dict[str, Any]) -> bytes:
    """
    Fill FDA Form 1571 (IND Application) with complete field and checkbox coverage.
    Covers Sections 6B, 7A, 8, 11, 12, 14, 15 checkboxes plus all text fields.
    """
    if form_data.get("sponsor_city"):
        sponsor_addr = {
            "address1": _safe_str(form_data.get("sponsor_address")),
            "address2": "",
            "city": _safe_str(form_data.get("sponsor_city")),
            "state": _safe_str(form_data.get("sponsor_state")),
            "zipcode": _safe_str(form_data.get("sponsor_zipcode")),
            "country": _safe_str(form_data.get("sponsor_country")),
        }
    else:
        sponsor_addr = _parse_address(form_data.get("sponsor_address"))

    drug_detail = _safe_str(form_data.get("drug_name", ""))
    dosage_form = _safe_str(form_data.get("dosage_form"))
    route = _safe_str(form_data.get("route_of_administration"))
    protocol_number = _safe_str(form_data.get("protocol_number"))

    if dosage_form:
        drug_detail += f" ({dosage_form})"
    if route:
        drug_detail += f" - {route}"
    if protocol_number:
        drug_detail += f" [{protocol_number}]"

    from datetime import datetime as _dt
    date_signed = _safe_str(form_data.get("date_signed", ""))
    submission_date = _safe_str(form_data.get("submission_date")) or date_signed or _dt.utcnow().strftime("%m/%d/%Y")

    text_fields = {
        "db_ind_id": _safe_str(form_data.get("ind_number")),
        "db_serial_no": _safe_str(form_data.get("serial_number", "")),
        "db_drug_names": drug_detail or _safe_str(form_data.get("drug_name", "")),
        "db_indication": _safe_str(form_data.get("indication")),
        "db_sponsor_name": _safe_str(form_data.get("sponsor_name")),
        "db_sponsor_or_rep": _safe_str(form_data.get("signed_by") or form_data.get("sponsor_name", "")),
        "db_sponsor_address_1": sponsor_addr["address1"],
        "db_sponsor_address_2": sponsor_addr["address2"],
        "db_sponsor_city": sponsor_addr["city"],
        "db_sponsor_state": sponsor_addr["state"],
        "db_sponsor_zipcode": sponsor_addr["zipcode"],
        "db_sponsor_country": sponsor_addr["country"],
        "db_sponsor_phone": _safe_str(form_data.get("contact_phone")),
        "db_sponsor_email": _safe_str(form_data.get("contact_email")),
        "db_sponsor_fax": _safe_str(form_data.get("sponsor_fax", "")),
        "db_name_title1_clin_invest": _safe_str(form_data.get("contact_person") or form_data.get("monitor_name")),
        "db_name_title2_safety_info": _safe_str(form_data.get("safety_officer") or form_data.get("contact_person", "")),
        "db_sbmsn_date": submission_date,
        "db_sig_date": date_signed or submission_date,
        # Page 2 applicant block — mirrors sponsor
        "db_aplcnt_address_1": sponsor_addr["address1"],
        "db_aplcnt_address_2": sponsor_addr["address2"],
        "db_aplcnt_city": sponsor_addr["city"],
        "db_aplcnt_state": sponsor_addr["state"],
        "db_aplcnt_zipcode": sponsor_addr["zipcode"],
        "db_aplcnt_country": sponsor_addr["country"],
        "db_aplcnt_phone": _safe_str(form_data.get("contact_phone")),
        "db_alt_contact_name": _safe_str(form_data.get("alt_contact_name", "")),
    }

    indication = _safe_str(form_data.get("indication"))
    if indication:
        text_fields["db_indication_1"] = indication

    umls_cui = _safe_str(form_data.get("indication_umls_cui"))
    if umls_cui:
        text_fields["db_snomed"] = umls_cui

    cross_refs = form_data.get("cross_reference_inds")
    if cross_refs and isinstance(cross_refs, list):
        text_fields["db_list_IND_NDA_DMF_BLA_nmbrs"] = ", ".join(str(r) for r in cross_refs)

    proto_title = _safe_str(form_data.get("protocol_title"))
    if proto_title:
        text_fields["db_purpose"] = proto_title[:200]

    alt_addr_str = _safe_str(form_data.get("alt_contact_address"))
    if alt_addr_str:
        alt_addr = _parse_address(alt_addr_str)
        text_fields["db_alt_contact_address_1"] = alt_addr["address1"]
        text_fields["db_alt_contact_address_2"] = alt_addr["address2"]
        text_fields["db_alt_contact_city"] = alt_addr["city"]
        text_fields["db_alt_contact_state"] = alt_addr["state"]
        text_fields["db_alt_contact_zipcode"] = alt_addr["zipcode"]
        text_fields["db_alt_contact_country"] = alt_addr["country"]
    text_fields["db_alt_contact_email"] = _safe_str(form_data.get("contact_email"))

    # --- Checkboxes ---
    checkbox_values = {}

    # Section 6B: Commercial vs Research purpose
    submission_type = (_safe_str(form_data.get("submission_type")) or "").lower()
    if "commercial" in submission_type:
        checkbox_values["db_purpose_commercial"] = True
        checkbox_values["db_purpose_research"] = False
    elif "research" in submission_type or submission_type:
        checkbox_values["db_purpose_research"] = True
        checkbox_values["db_purpose_commercial"] = False
    else:
        checkbox_values["db_purpose_research"] = True

    # Section 7A: Rare disease & Orphan Designation
    indication_lower = _safe_str(form_data.get("indication")).lower()
    is_rare = any(kw in indication_lower for kw in ("rare", "orphan", "chagas", "neglected"))
    checkbox_values["db_rare_disease_desg_y"] = is_rare
    checkbox_values["db_rare_disease_desg_n"] = not is_rare
    checkbox_values["db_orphan_desg_y"] = False
    checkbox_values["db_orphan_desg_n"] = True

    # Section 8: Phase of Clinical Investigation
    phase_checks = _phase_to_checkboxes(form_data.get("study_phase"))
    checkbox_values.update(phase_checks)

    phase_str = _safe_str(form_data.get("study_phase")).lower()
    if "other" in phase_str or ("/" in phase_str and not any(c.isdigit() for c in phase_str)):
        text_fields["db_clin_inves_phases_other"] = _safe_str(form_data.get("study_phase"))

    # Section 11: "This submission contains the following"
    if "initial" in submission_type or not submission_type:
        checkbox_values["db_sbmsn_contains_1"] = True
    if "amendment" in submission_type:
        checkbox_values["db_sbmsn_contains_protocol_1"] = True
    if "change" in submission_type:
        checkbox_values["db_sbmsn_contains_protocol_2"] = True
    if "safety" in submission_type or "dsur" in submission_type:
        checkbox_values["db_sbmsn_contains_5"] = True
    if "response" in submission_type and "hold" in submission_type:
        checkbox_values["db_sbmsn_contains_3"] = True
    if "annual" in submission_type:
        checkbox_values["db_sbmsn_contains_4"] = True
    if "information" in submission_type:
        checkbox_values["db_sbmsn_contains_information_1"] = True
    if "pharmacology" in submission_type or "toxicology" in submission_type:
        checkbox_values["db_sbmsn_contains_information_2"] = True
    if "clinical" in submission_type and "safety" in submission_type:
        checkbox_values["db_sbmsn_contains_information_3"] = True

    # Section 12: Combination product
    checkbox_values["db_comb_prod_n"] = True
    checkbox_values["db_comb_prod_y"] = False

    # Section 14: Contents of Application
    checkbox_values["db_contents_of_application_1"] = True
    checkbox_values["db_contents_of_application_2"] = True
    checkbox_values["db_contents_of_application_3"] = True
    checkbox_values["db_contents_of_application_4"] = True
    checkbox_values["db_contents_of_application_5"] = True
    checkbox_values["db_contents_of_application_6"] = True
    checkbox_values["db_contents_of_application_6_a"] = True
    checkbox_values["db_contents_of_application_6_b"] = True
    checkbox_values["db_contents_of_application_6_c"] = True
    checkbox_values["db_contents_of_application_6_d"] = True
    checkbox_values["db_contents_of_application_7"] = True
    checkbox_values["db_contents_of_application_8"] = True
    checkbox_values["db_contents_of_application_9"] = True

    # Section 15: Contract Research Organization
    checkbox_values["db_clin_study_contract_org_1_n"] = True
    checkbox_values["db_clin_study_contract_org_1_y"] = False
    checkbox_values["db_clin_study_contract_org_2_n"] = True
    checkbox_values["db_clin_study_contract_org_2_y"] = False

    return _fill_pdf(TEMPLATE_1571, text_fields, checkbox_values)


def fill_1572(form_data: Dict[str, Any]) -> bytes:
    """
    Fill FDA Form 1572 (Statement of Investigator) with complete field coverage.
    Supports multi-site, multi-lab, and additional IRB continuation rows.
    """
    if form_data.get("investigator_city"):
        inv_addr = {
            "address1": _safe_str(form_data.get("investigator_address")),
            "address2": "",
            "city": _safe_str(form_data.get("investigator_city")),
            "state": _safe_str(form_data.get("investigator_state")),
            "zipcode": _safe_str(form_data.get("investigator_zip")),
            "country": _safe_str(form_data.get("investigator_country")),
        }
    else:
        inv_addr = _parse_address(form_data.get("investigator_address"))

    if form_data.get("irb_city"):
        irb_addr = {
            "address1": _safe_str(form_data.get("irb_address")),
            "address2": "",
            "city": _safe_str(form_data.get("irb_city")),
            "state": _safe_str(form_data.get("irb_state")),
            "zipcode": _safe_str(form_data.get("irb_zip")),
            "country": _safe_str(form_data.get("irb_country")),
        }
    else:
        irb_addr = _parse_address(form_data.get("irb_address"))

    proto_code = _safe_str(form_data.get("protocol_number", ""))
    proto_title = _safe_str(form_data.get("protocol_title", ""))
    prot_display = proto_title[:150] if proto_title else proto_code

    date_signed = _safe_str(form_data.get("date_signed", ""))

    text_fields = {
        "db_invest_name": _safe_str(form_data.get("investigator_name")),
        "db_inv_address1": inv_addr["address1"],
        "db_inv_address2": inv_addr.get("address2", ""),
        "db_inv_city": inv_addr["city"],
        "db_inv_state": inv_addr["state"],
        "db_inv_zip": inv_addr["zipcode"],
        "db_inv_country": inv_addr["country"],
        "db_prot_name_code": prot_display,
        "db_irb_name": _safe_str(form_data.get("irb_name")),
        "db_irb_address1": irb_addr["address1"],
        "db_irb_address2": irb_addr.get("address2", ""),
        "db_irb_city": irb_addr["city"],
        "db_irb_state": irb_addr["state"],
        "db_irb_zip": irb_addr["zipcode"],
        "db_irb_country": irb_addr["country"],
        "db_sig_date": date_signed,
    }

    # --- Sub-investigators (text field, NOT IRB continuation) ---
    sub_invs = form_data.get("sub_investigators")
    if sub_invs:
        if isinstance(sub_invs, list):
            names = []
            for si in sub_invs:
                if isinstance(si, dict):
                    names.append(si.get("name", str(si)))
                else:
                    names.append(str(si))
            text_fields["db_sub_inv_names"] = "\n".join(names)
        elif isinstance(sub_invs, str):
            text_fields["db_sub_inv_names"] = sub_invs

    # --- Research facility / first study site ---
    raw_facility = form_data.get("research_facility")
    if isinstance(raw_facility, list):
        if raw_facility:
            text_fields["db_loc_name"] = _safe_str(raw_facility[0])
    elif raw_facility:
        text_fields["db_loc_name"] = _safe_str(raw_facility)

    raw_fac_addr = form_data.get("research_facility_address")
    first_fac_addr = raw_fac_addr[0] if isinstance(raw_fac_addr, list) and raw_fac_addr else _safe_str(raw_fac_addr)
    if first_fac_addr:
        parsed_loc = _parse_address(first_fac_addr)
        text_fields["db_loc_address1"] = parsed_loc["address1"]
        text_fields["db_loc_address2"] = parsed_loc.get("address2", "")
        text_fields["db_loc_city"] = parsed_loc["city"]
        text_fields["db_loc_state"] = parsed_loc["state"]
        text_fields["db_loc_zip"] = parsed_loc["zipcode"]
        text_fields["db_loc_country"] = parsed_loc["country"]

    # --- Study sites with continuation rows ---
    study_sites = form_data.get("study_sites")
    if study_sites and isinstance(study_sites, list):
        first_site = study_sites[0] if study_sites else {}
        if isinstance(first_site, dict):
            if not text_fields.get("db_loc_name"):
                text_fields["db_loc_name"] = _safe_str(first_site.get("site_name", ""))
            site_addr_str = _safe_str(first_site.get("site_address") or first_site.get("address", ""))
            if site_addr_str and not text_fields.get("db_loc_address1"):
                site_addr = _parse_address(site_addr_str)
                text_fields["db_loc_address1"] = site_addr["address1"]
                text_fields["db_loc_address2"] = site_addr["address2"]
                text_fields["db_loc_city"] = site_addr["city"]
                text_fields["db_loc_state"] = site_addr["state"]
                text_fields["db_loc_zip"] = site_addr["zipcode"]
                text_fields["db_loc_country"] = site_addr["country"]

        for i, site in enumerate(study_sites[1:], start=1):
            if i > 42:
                break
            if isinstance(site, dict):
                s_name = site.get("site_name", "")
                s_addr = _parse_address(site.get("site_address") or site.get("address", ""))
                text_fields[f"db_loc_cont{i}_name"] = _safe_str(s_name)
                text_fields[f"db_loc_cont{i}_address1"] = s_addr["address1"]
                text_fields[f"db_loc_cont{i}_address2"] = s_addr["address2"]
                text_fields[f"db_loc_cont{i}_city"] = s_addr["city"]
                text_fields[f"db_loc_cont{i}_state"] = s_addr["state"]
                text_fields[f"db_loc_cont{i}_zip"] = s_addr["zipcode"]
                text_fields[f"db_loc_cont{i}_country"] = s_addr["country"]

    # --- Clinical lab with continuation rows ---
    raw_lab = form_data.get("clinical_lab")
    if isinstance(raw_lab, list):
        if raw_lab:
            text_fields["db_lab_name"] = _safe_str(raw_lab[0])
    elif raw_lab:
        text_fields["db_lab_name"] = _safe_str(raw_lab)

    raw_lab_addr = form_data.get("clinical_lab_address")
    first_lab_addr = raw_lab_addr[0] if isinstance(raw_lab_addr, list) and raw_lab_addr else _safe_str(raw_lab_addr)
    if first_lab_addr:
        parsed_lab = _parse_address(first_lab_addr)
        text_fields["db_lab_address1"] = parsed_lab["address1"]
        text_fields["db_lab_address2"] = parsed_lab.get("address2", "")
        text_fields["db_lab_city"] = parsed_lab["city"]
        text_fields["db_lab_state"] = parsed_lab["state"]
        text_fields["db_lab_zip"] = parsed_lab["zipcode"]
        text_fields["db_lab_country"] = parsed_lab["country"]

    labs = form_data.get("clinical_laboratories")
    if labs and isinstance(labs, list):
        first_lab = labs[0] if labs else {}
        if isinstance(first_lab, dict):
            if not text_fields.get("db_lab_name"):
                text_fields["db_lab_name"] = _safe_str(first_lab.get("lab_name", ""))
            lab_addr = _parse_address(first_lab.get("lab_address", ""))
            if not text_fields.get("db_lab_address1"):
                text_fields["db_lab_address1"] = lab_addr["address1"]
                text_fields["db_lab_address2"] = lab_addr["address2"]
                text_fields["db_lab_city"] = lab_addr["city"]
                text_fields["db_lab_state"] = lab_addr["state"]
                text_fields["db_lab_zip"] = lab_addr["zipcode"]
                text_fields["db_lab_country"] = lab_addr["country"]

        for i, lab in enumerate(labs[1:], start=1):
            if i > 42:
                break
            if isinstance(lab, dict):
                l_name = lab.get("lab_name", "")
                l_addr = _parse_address(lab.get("lab_address", ""))
                text_fields[f"db_lab_cont{i}_name"] = _safe_str(l_name)
                text_fields[f"db_lab_cont{i}_address1"] = l_addr["address1"]
                text_fields[f"db_lab_cont{i}_address2"] = l_addr["address2"]
                text_fields[f"db_lab_cont{i}_city"] = l_addr["city"]
                text_fields[f"db_lab_cont{i}_state"] = l_addr["state"]
                text_fields[f"db_lab_cont{i}_zip"] = l_addr["zipcode"]
                text_fields[f"db_lab_cont{i}_country"] = l_addr["country"]

    # --- Additional IRBs (separate from sub-investigators) ---
    irb_conts = form_data.get("additional_irbs")
    if irb_conts and isinstance(irb_conts, list):
        for i, irb in enumerate(irb_conts, start=1):
            if i > 7:
                break
            if isinstance(irb, dict):
                i_addr = _parse_address(irb.get("irb_address", ""))
                text_fields[f"db_irb_cont{i}_name"] = _safe_str(irb.get("irb_name", ""))
                text_fields[f"db_irb_cont{i}_address1"] = i_addr["address1"]
                text_fields[f"db_irb_cont{i}_address2"] = i_addr["address2"]
                text_fields[f"db_irb_cont{i}_city"] = i_addr["city"]
                text_fields[f"db_irb_cont{i}_state"] = i_addr["state"]
                text_fields[f"db_irb_cont{i}_zip"] = i_addr["zipcode"]
                text_fields[f"db_irb_cont{i}_country"] = i_addr["country"]

    # --- Checkboxes ---
    checkbox_values = {"db_cv": True}

    phase = _clean_phase_str(form_data.get("study_phase", ""))
    if phase:
        phase_lower = phase.lower()
        if "1" in phase_lower:
            checkbox_values["db_phase_1"] = True
        if "2" in phase_lower or "3" in phase_lower:
            checkbox_values["db_phase_2_3"] = True

    return _fill_pdf(TEMPLATE_1572, text_fields, checkbox_values)
