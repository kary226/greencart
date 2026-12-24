import express from 'express';
import authStaff from '../middlewares/authStaff.js';
import {
    listerNotifications, compterNonLues, marquerLues, cleVapid, abonner, desabonner, essai,
} from '../controllers/notificationStaffController.js';

const router = express.Router();

router.get('/', authStaff, listerNotifications);
router.get('/compteur', authStaff, compterNonLues);
router.post('/lues', authStaff, marquerLues);
router.get('/cle', authStaff, cleVapid);
router.post('/abonner', authStaff, abonner);
router.post('/desabonner', authStaff, desabonner);
router.post('/essai', authStaff, essai);

export default router;