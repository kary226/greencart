import jwt from 'jsonwebtoken';
import StaffUser from '../models/StaffUser.js';
import { TYPE_STAFF } from './jwtTypes.js';

/**
 * Sessions staff révocables.
 *
 * Un token staff vit 7 jours. Sans ceci, le serveur n'avait aucun moyen de
 * dire « ce token ne vaut plus rien » : se déconnecter n'effaçait que le
 * cookie du navigateur, et une copie du token (malware, poste partagé,
 * fuite) restait utilisable jusqu'à son expiration — l'A2F n'y change rien,
 * puisqu'elle n'est demandée qu'à la connexion.
 *
 * Mécanisme : chaque compte porte un compteur `tokenVersion`. Le token en
 * embarque la valeur (`tv`) au moment de sa signature. Si le compteur du
 * compte a bougé depuis, le token est refusé. Incrémenter le compteur
 * révoque d'un coup TOUTES les sessions du compte.
 *
 * Compatibilité : un token émis avant ce mécanisme n'a pas de `tv` — il est
 * lu comme 0, comme le compteur d'un compte qui n'en a pas encore. Personne
 * n'est déconnecté au déploiement.
 */

export const DUREE_SESSION = '7d';

/** Signe un token staff portant la version courante du compteur du compte. */
export const signerTokenStaff = (staffUser) =>
    jwt.sign(
        { id: staffUser._id, typ: TYPE_STAFF, tv: staffUser.tokenVersion ?? 0 },
        process.env.JWT_SECRET,
        { expiresIn: DUREE_SESSION }
    );

/** Vrai si le token a été émis avant la dernière révocation du compte. */
export const tokenStaffRevoque = (tokenDecode, staffUser) =>
    (tokenDecode?.tv ?? 0) !== (staffUser?.tokenVersion ?? 0);

/** Révoque toutes les sessions d'un compte (incrément atomique). */
export const revoquerSessionsStaff = (id) =>
    StaffUser.updateOne({ _id: id }, { $inc: { tokenVersion: 1 } });