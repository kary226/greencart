import mongoose from "mongoose";

// Boîte de réception d'un membre du staff (aujourd'hui : le commerçant).
// Chaque notification est d'abord ENREGISTRÉE ici, puis poussée sur le
// téléphone : si la push échoue (téléphone éteint, permission refusée), le
// commerçant la retrouve de toute façon dans l'application.
const notificationStaffSchema = new mongoose.Schema({
    destinataireId: { type: mongoose.Schema.Types.ObjectId, ref: 'staffuser', required: true },
    boutiqueId: { type: mongoose.Schema.Types.ObjectId, ref: 'boutique', default: null },
    type: { type: String, required: true },
    titre: { type: String, required: true, maxlength: 120 },
    corps: { type: String, default: '', maxlength: 300 },
    lien: { type: String, default: '/commercant/dashboard' },
    lu: { type: Boolean, default: false },
}, { timestamps: true });

notificationStaffSchema.index({ destinataireId: 1, createdAt: -1 });
notificationStaffSchema.index({ destinataireId: 1, lu: 1 });
// Nettoyage automatique après 90 jours.
notificationStaffSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

const NotificationStaff = mongoose.models.notificationstaff || mongoose.model('notificationstaff', notificationStaffSchema);
export default NotificationStaff;