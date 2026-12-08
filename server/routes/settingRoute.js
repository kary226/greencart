import express from 'express';
import { getSetting, updateSetting, getAllSettings } from '../controllers/settingController.js';
import authStaff from '../middlewares/authStaff.js';
import { requirePermission } from '../middlewares/permission.js';
import { lectureSetting, ecritureSetting } from '../middlewares/settingAccess.js';

const router = express.Router();

// [SÉCURITÉ] /all AVANT /:key. Déclarée après, elle était avalée par /:key
// (key = "all") : le vidage complet n'était protégé que par cet accident
// d'ordre. Elle est maintenant déclarée en premier ET réservée à
// admin.configure — plus rien ne dépend de l'ordre des routes.
router.get('/all', authStaff, requirePermission('admin.configure'), getAllSettings);

// Lecture : publique UNIQUEMENT pour la liste blanche de la boutique
// (voir middlewares/settingAccess.js) ; les autres clés exigent une session
// staff et le droit correspondant.
router.get('/:key', lectureSetting, getSetting);

// Routes protégées (admin seulement)
//
// [PHASE 3 — migration authSeller → RBAC, 23 août 2026] Deux appelants
// vivants, tous deux sous SuperAdminLayout (staffToken) :
//   - pages/admin/Settings.jsx (paramètres généraux, gaté par
//     admin.configure côté menu)
//   - pages/seller/ColisSheinManager.jsx, montée sous /admin/colis-shein
//     (taux de change, horaires, messages SHEIN — gaté par shein.view côté
//     menu, mais la MUTATION doit exiger shein.update, pas seulement la
//     lecture qui gate juste l'affichage du menu)
// requireAnyPermission couvre les deux profils sans forcer un
// admin.configure sur un simple assistant_shein qui n'a que shein.*.
// Le droit exigé dépend de la CLÉ écrite : shein.update ne suffit que pour
// les clés « shein* » (un assistant Shein ne peut plus toucher aux seuils
// financiers), tout le reste exige admin.configure.
router.post('/update', ecritureSetting, updateSetting);

export default router;