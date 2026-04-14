import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

const ADMIN_ROLES = ['ADMIN', 'SYSTEM_ADMIN'];

export default function ProtectedRoute({ children, allowedRoles }) {
    const token = localStorage.getItem('agentictrial_token');
    const location = useLocation();

    if (!token) return <Navigate to="/login" replace />;

    let user = {};
    try { user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}'); } catch { user = {}; }
    const role = user.role || '';
    const isAdmin = ADMIN_ROLES.includes(role);
    const isUserRoute = location.pathname.startsWith('/user');

    if (allowedRoles) {
        if (allowedRoles.includes('ADMIN') && !isAdmin) {
            return <Navigate to="/user" replace />;
        }
        if (allowedRoles.includes('NON_ADMIN') && isAdmin) {
            return <Navigate to="/" replace />;
        }
    }

    return children;
}
