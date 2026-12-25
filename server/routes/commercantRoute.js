import express from 'express';
import { upload } from '../configs/multer.js';
import authStaff, { requireRole } from '../middlewares/authStaff.js';
import requireBoutiqueActive from '../middlewares/requireBoutiqueActive.js';
import cacheControl from '../middlewares/cacheControl.js';
import { publicCatalogLimiter } from '../middlewares/rateLimiters.js';
import {
    getMonTableauDeBord,
    getMesCommandes,
    getMesVentes,
    getMesPrix,
    getMesBannieres,
    addMaBanniere,
    updateMaBanniere,
    deleteMaBanniere,
    getBannieresVitrine,
    getBoutiquesPubliques,
    getMesRayons,
    addMonRayon,
    updateMonRayon,
    deleteMonRayon,
    setArticlesDuRayon,
} from '../controllers/espaceCommercantController.js';

const commercantRouter = express.Router();

// ── Routes PUBLIQUES (vitrine) ────────────────────────────────────────────
commercantRouter.get('/boutiques-publiques', cacheControl(60), publicCatalogLimiter, getBoutiquesPubliques);
commercantRouter.get('/vitrine/:boutiqueId/bannieres', cacheControl(60), publicCatalogLimiter, getBannieresVitrine);

// ── Routes COMMERÇANT ─────────────────────────────────────────────────────
commercantRouter.get('/tableau-de-bord', authStaff, requireRole('commercant'), getMonTableauDeBord);
commercantRouter.get('/commandes', authStaff, requireRole('commercant'), getMesCommandes);
commercantRouter.get('/ventes', authStaff, requireRole('commercant'), getMesVentes);
commercantRouter.get('/prix', authStaff, requireRole('commercant'), getMesPrix);

commercantRouter.get('/bannieres', authStaff, requireRole('commercant'), getMesBannieres);
commercantRouter.post(
    '/bannieres',
    authStaff, requireRole('commercant'), requireBoutiqueActive,
    upload.single('image'),
    addMaBanniere
);
commercantRouter.patch(
    '/bannieres/:id',
    authStaff, requireRole('commercant'), requireBoutiqueActive,
    upload.single('image'),
    updateMaBanniere
);
commercantRouter.delete(
    '/bannieres/:id',
    authStaff, requireRole('commercant'), requireBoutiqueActive,
    deleteMaBanniere
);

commercantRouter.get('/rayons', authStaff, requireRole('commercant'), getMesRayons);
commercantRouter.post('/rayons', authStaff, requireRole('commercant'), requireBoutiqueActive, upload.single('image'), addMonRayon);
commercantRouter.patch('/rayons/:id', authStaff, requireRole('commercant'), requireBoutiqueActive, upload.single('image'), updateMonRayon);
commercantRouter.delete('/rayons/:id', authStaff, requireRole('commercant'), requireBoutiqueActive, deleteMonRayon);
commercantRouter.put('/rayons/:id/articles', authStaff, requireRole('commercant'), requireBoutiqueActive, setArticlesDuRayon);

export default commercantRouter;