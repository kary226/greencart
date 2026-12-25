import mongoose from "mongoose";

const pushSubscriptionSchema = new mongoose.Schema({
    // Un appareil n'a qu'UN abonnement push, mais on peut y être connecté à la
    // fois comme client et comme commerçant : les deux comptes sont rangés
    // séparément pour que l'un n'écrase plus l'autre.
    userId: { type: String, default: null, ref: 'user' },
    staffId: { type: String, default: null, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
        p256dh: { type: String, required: true },
        auth: { type: String, required: true }
    },
    userAgent: { type: String, default: '' }
}, { timestamps: true });

const PushSubscription = mongoose.models.pushsubscription || mongoose.model('pushsubscription', pushSubscriptionSchema);

export default PushSubscription;