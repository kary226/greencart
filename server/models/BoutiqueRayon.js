import mongoose from "mongoose";

// Catégorie propre à une boutique (« Soie », « Coton »…), créée par le
// commerçant pour ranger SES articles. Distincte des catégories de la
// plateforme, que seul l'admin gère : ici, rien ne touche au catalogue global.
const boutiqueRayonSchema = new mongoose.Schema({
    boutiqueId: { type: mongoose.Schema.Types.ObjectId, ref: 'boutique', required: true, index: true },
    nom: { type: String, required: true, trim: true, maxlength: 40 },
    image: { type: String, default: null },
    publicId: { type: String, default: null },
    ordre: { type: Number, default: 0 },
}, { timestamps: true });

const BoutiqueRayon = mongoose.models.boutiquerayon || mongoose.model('boutiquerayon', boutiqueRayonSchema);
export default BoutiqueRayon;