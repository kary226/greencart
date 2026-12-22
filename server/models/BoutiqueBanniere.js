import mongoose from "mongoose";

// Bannière posée par un commerçant sur la vitrine de SA boutique.
//
// Volontairement distincte du modèle Banner (bannières de la plateforme sur
// la page d'accueil) : les deux n'ont ni le même propriétaire, ni les mêmes
// emplacements, ni les mêmes droits. Les mélanger aurait obligé à filtrer
// chaque lecture de la page d'accueil pour en exclure celles des boutiques.
const boutiqueBanniereSchema = new mongoose.Schema({
    boutiqueId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'boutique',
        required: true,
        index: true,
    },
    image: { type: String, required: true },
    // Identifiant Cloudinary, pour supprimer l'image quand la bannière l'est.
    publicId: { type: String, default: null },
    titre: { type: String, default: '', trim: true, maxlength: 80 },
    sousTitre: { type: String, default: '', trim: true, maxlength: 160 },
    // Où la bannière s'affiche sur la vitrine :
    //  - haut   : en tête de page, sous l'identité de la boutique
    //  - milieu : insérée entre deux rangées d'articles
    //  - bas    : après la dernière rangée d'articles
    emplacement: {
        type: String,
        enum: ['haut', 'milieu', 'bas'],
        default: 'haut',
    },
    // Article de la boutique vers lequel la bannière renvoie (optionnel).
    // Sans article, la bannière est purement informative.
    produitId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'product',
        default: null,
    },
    ordre: { type: Number, default: 0 },
    actif: { type: Boolean, default: true },
}, { timestamps: true });

boutiqueBanniereSchema.index({ boutiqueId: 1, emplacement: 1, ordre: 1 });

const BoutiqueBanniere =
    mongoose.models.boutiquebanniere || mongoose.model('boutiquebanniere', boutiqueBanniereSchema);

export default BoutiqueBanniere;