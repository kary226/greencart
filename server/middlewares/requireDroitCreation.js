import { acteurDepuisRequete } from './authActeur.js';

// Un commerçant ne crée JAMAIS d'article.
//
// Nouveau fonctionnement : c'est l'admin qui met les articles en ligne et les
// attribue à une boutique ; le commerçant se contente d'en tenir les
// quantités à jour et de les retirer de la vente.
//
// Avant, ce droit s'accordait boutique par boutique (`peutCreerProduits`).
// Le champ reste en base pour ne pas casser les anciennes données, mais il
// n'ouvre plus rien : même une boutique dont le droit était resté à `true`
// est désormais refusée ici.
//
// Placé en middleware et AVANT le traitement de l'upload, pour refuser sans
// avoir chargé les photos en mémoire.
//
// Ne concerne que les commerçants : un admin (staff ou compte vendeur) crée
// toujours librement.
const requireDroitCreation = (req, res, next) => {
    const acteur = acteurDepuisRequete(req);
    if (!acteur || acteur.role !== 'commercant') return next();

    return res.status(403).json({
        success: false,
        creationNonAutorisee: true,
        message: "L'ajout d'articles est géré par l'administrateur. Vous pouvez ajuster les quantités de vos articles.",
    });
};

export default requireDroitCreation;