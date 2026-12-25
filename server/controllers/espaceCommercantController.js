import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Boutique from '../models/Boutique.js';
import BoutiqueBanniere from '../models/BoutiqueBanniere.js';
import BoutiqueRayon from '../models/BoutiqueRayon.js';
import { assainirTexte } from '../utils/assainir.js';
import { getIdsBoutiquesSuspendues } from '../services/boutiqueService.js';
import { chargerCoutsAchat, reversementLigne } from '../services/walletService.js';

// ══════════════════════════════════════════════════════════════════════
//  ESPACE COMMERÇANT — version « stock en boutique »
//
//  Le commerçant ne vend pas depuis ce site : il y met en ligne le stock
//  qu'il a déjà en boutique physique. Son espace se résume donc à :
//    - suivre ce qui s'est vendu EN QUANTITÉS (jamais en montants),
//    - confirmer qu'il a bien les articles commandés,
//    - garder ses quantités à jour,
//    - animer sa vitrine avec des bannières.
//
//  Le prix de vente au client ne sort JAMAIS de ce fichier. Le commerçant voit
//  uniquement ce qui lui est reversé (le prix d'achat de ses articles).
// ══════════════════════════════════════════════════════════════════════

const MAX_BANNIERES = 15;
const SEUIL_STOCK_BAS = 5;
const EMPLACEMENTS = ['haut', 'milieu', 'bas'];

// Une commande annulée ou retournée n'est pas une vente : on ne la compte pas
// dans les quantités vendues.
const STATUTS_NON_VENDUS = ['Cancelled', 'Returned'];

const boutiqueDuCommercant = (req) => req.staffUser?.boutiqueId || null;

// ── Statut tel qu'un commerçant doit le lire ──────────────────────────────
// Même logique que le circuit de confirmation côté commandes, mais sans
// aucune mention d'argent : « fonds disponibles » n'a pas de sens ici.
const statutCommercant = (order, aConfirme) => {
    if (order.status === 'Cancelled') {
        return { cle: 'annulee', libelle: 'Annulée', ton: 'neutre' };
    }
    if (order.status === 'Returned') {
        return order.retourEtat === 'endommage'
            ? { cle: 'retournee', libelle: 'Retournée — article endommagé', ton: 'neutre' }
            : { cle: 'retournee', libelle: 'Retournée — remise en stock', ton: 'neutre' };
    }
    if (!aConfirme) {
        return { cle: 'a_confirmer', libelle: 'À confirmer', ton: 'action' };
    }
    if (order.status === 'Delivered') {
        return { cle: 'livree', libelle: 'Livrée', ton: 'succes' };
    }
    if (!order.confirmeParAdminLe) {
        return { cle: 'confirmee', libelle: 'Confirmée — en cours de validation', ton: 'attente' };
    }
    return { cle: 'validee', libelle: 'Validée — en préparation', ton: 'succes' };
};

const aConfirmeCetteBoutique = (order, boutiqueId) =>
    (order.confirmationsBoutiques || []).some(
        (c) => c.boutiqueId?.toString() === boutiqueId.toString()
    );

const stockTotalProduit = (p) => {
    if (Array.isArray(p.variants) && p.variants.length > 0) {
        return p.variants.reduce((somme, v) => somme + (Number(v.stock) || 0), 0);
    }
    return Number(p.stock) || 0;
};

// ── GET /api/commercant/prix ──────────────────────────────────────────────
// Le prix d'achat (ce que RAMCI reverse au commerçant) des articles de SA
// boutique, et rien d'autre : ni prix de vente, ni marge.
export const getMesPrix = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) {
            return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });
        }
        const produits = await Product.find({ boutiqueId, isArchived: { $ne: true } })
            .select('purchasePrice')
            .lean();
        const prix = Object.fromEntries(produits.map((p) => [String(p._id), Number(p.purchasePrice) || 0]));
        res.json({ success: true, prix });
    } catch (error) {
        console.error('Erreur getMesPrix:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// ── GET /api/commercant/tableau-de-bord ───────────────────────────────────
export const getMonTableauDeBord = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) {
            return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });
        }
        const idStr = boutiqueId.toString();

        const [orders, produits] = await Promise.all([
            Order.find({
                'items.boutiqueId': boutiqueId,
                status: { $ne: 'pending_payment' },
            })
                .select('items.boutiqueId items.product items.name items.image items.quantity status confirmationsBoutiques createdAt')
                .sort({ createdAt: -1 })
                .limit(1000)
                .lean(),
            Product.find({ boutiqueId, isArchived: { $ne: true } })
                .select('name image stock variants inStock')
                .lean(),
        ]);

        // 7 derniers jours, du plus ancien au plus récent.
        const jours = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setUTCDate(d.getUTCDate() - i);
            jours.push(d.toISOString().slice(0, 10));
        }
        const parJour = Object.fromEntries(jours.map((j) => [j, 0]));

        const maintenant = Date.now();
        const il7j = maintenant - 7 * 24 * 3600 * 1000;
        const il30j = maintenant - 30 * 24 * 3600 * 1000;

        let vendusTotal = 0;
        let vendus7j = 0;
        let vendus30j = 0;
        let aConfirmer = 0;
        let commandesActives = 0;
        const parProduit = new Map();

        for (const order of orders) {
            if (STATUTS_NON_VENDUS.includes(order.status)) continue;
            commandesActives += 1;

            const mesLignes = (order.items || []).filter((it) => it.boutiqueId?.toString() === idStr);
            if (mesLignes.length === 0) continue;

            if (!aConfirmeCetteBoutique(order, boutiqueId)) aConfirmer += 1;

            const quantiteCommande = mesLignes.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
            const date = new Date(order.createdAt);
            const t = date.getTime();

            vendusTotal += quantiteCommande;
            if (t >= il30j) vendus30j += quantiteCommande;
            if (t >= il7j) vendus7j += quantiteCommande;

            const cle = date.toISOString().slice(0, 10);
            if (cle in parJour) parJour[cle] += quantiteCommande;

            for (const it of mesLignes) {
                const idProduit = (it.product || it.name || '').toString();
                if (!idProduit) continue;
                const courant = parProduit.get(idProduit) || { nom: it.name || 'Article', image: it.image || null, quantite: 0 };
                courant.quantite += Number(it.quantity) || 0;
                parProduit.set(idProduit, courant);
            }
        }

        const topProduits = [...parProduit.values()]
            .sort((a, b) => b.quantite - a.quantite)
            .slice(0, 5);

        // Alertes de stock : ce que le commerçant doit réapprovisionner (ou
        // retirer) en premier. Les articles volontairement retirés de la vente
        // (inStock false) sont comptés à part : ce n'est pas une alerte.
        let enRupture = 0;
        let stockBas = 0;
        let retiresDeLaVente = 0;
        const alertes = [];
        for (const p of produits) {
            const total = stockTotalProduit(p);
            if (!p.inStock && total > 0) {
                retiresDeLaVente += 1;
                continue;
            }
            if (total === 0) {
                enRupture += 1;
                alertes.push({ _id: p._id, nom: p.name, image: p.image?.[0] || null, stock: 0 });
            } else if (total <= SEUIL_STOCK_BAS) {
                stockBas += 1;
                alertes.push({ _id: p._id, nom: p.name, image: p.image?.[0] || null, stock: total });
            }
        }
        alertes.sort((a, b) => a.stock - b.stock);

        return res.json({
            success: true,
            stats: {
                vendusTotal,
                vendus7j,
                vendus30j,
                aConfirmer,
                commandes: commandesActives,
                articlesEnLigne: produits.filter((p) => p.inStock).length,
                enRupture,
                stockBas,
                retiresDeLaVente,
            },
            ventesParJour: jours.map((j) => ({ jour: j, quantite: parJour[j] })),
            topProduits,
            alertes: alertes.slice(0, 8),
        });
    } catch (error) {
        console.error('Erreur getMonTableauDeBord:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// ── GET /api/commercant/commandes ─────────────────────────────────────────
//
// Reconstruction champ par champ, jamais un filtrage de l'objet Order : un
// champ ajouté plus tard au modèle ne peut pas fuiter ici. Rien qui identifie
// le client, rien sur les autres boutiques, aucun prix ni montant.
export const getMesCommandes = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) {
            return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });
        }

        const orders = await Order.find({
            'items.boutiqueId': boutiqueId,
            status: { $ne: 'pending_payment' },
        })
            .sort({ createdAt: -1 })
            .limit(200)
            .lean();

        const coutsAchat = await chargerCoutsAchat(orders.flatMap((o) => o.items || []));

        const commandes = orders.map((order) => {
            const mesArticles = (order.items || []).filter(
                (item) => item.boutiqueId?.toString() === boutiqueId.toString()
            );
            const aConfirme = aConfirmeCetteBoutique(order, boutiqueId);
            const reverse = (item) => (
                item.availabilityStatus === 'unavailable'
                    ? 0
                    : reversementLigne(item, coutsAchat.get(item.product?.toString()))
            );

            return {
                _id: order._id,
                reference: order._id.toString().slice(-6).toUpperCase(),
                dateCommande: order.createdAt,
                articles: mesArticles.map((item) => ({
                    itemId: item._id,
                    availabilityStatus: item.availabilityStatus,
                    nom: item.name,
                    sku: item.sku,
                    image: item.image,
                    couleur: item.color,
                    taille: item.size,
                    quantite: item.quantity,
                    montantReverse: reverse(item),
                })),
                montantReverse: mesArticles.reduce((somme, item) => somme + reverse(item), 0),
                quantiteTotale: mesArticles.reduce((s, it) => s + (Number(it.quantity) || 0), 0),
                statut: statutCommercant(order, aConfirme),
                retourEtat: order.retourEtat || null,
                retourNote: order.retourNote || null,
            };
        });

        res.json({ success: true, commandes });
    } catch (error) {
        console.error('Erreur getMesCommandes:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// ── GET /api/commercant/ventes ────────────────────────────────────────────
//
// Les articles vendus, regroupés par article et variante : « qu'est-ce que
// j'ai vendu, en quelle quantité, et combien cela me rapporte ». Seules les
// commandes non annulées / non retournées comptent comme des ventes.
export const getMesVentes = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) {
            return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });
        }
        const idStr = boutiqueId.toString();

        const orders = await Order.find({
            'items.boutiqueId': boutiqueId,
            status: { $nin: ['pending_payment', ...STATUTS_NON_VENDUS] },
        })
            .select('items createdAt')
            .sort({ createdAt: -1 })
            .limit(1000)
            .lean();

        const coutsAchat = await chargerCoutsAchat(orders.flatMap((o) => o.items || []));

        // Période optionnelle (YYYY-MM-DD, bornes incluses). Le calendrier
        // (`jours`) couvre toujours toute la période pour marquer les jours
        // avec ventes ; la liste, elle, est filtrée.
        const jourValide = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
        const du = jourValide(req.query.du);
        const au = jourValide(req.query.au);

        const groupes = new Map();
        const jours = new Map();
        let quantiteTotale = 0;
        let montantTotal = 0;

        for (const order of orders) {
            const jour = new Date(order.createdAt).toISOString().slice(0, 10);
            const dansPeriode = (!du || jour >= du) && (!au || jour <= au);
            for (const item of order.items || []) {
                if (item.boutiqueId?.toString() !== idStr) continue;
                if (item.availabilityStatus === 'unavailable') continue;

                const quantite = Number(item.quantity) || 0;
                jours.set(jour, (jours.get(jour) || 0) + quantite);
                if (!dansPeriode) continue;
                const montant = reversementLigne(item, coutsAchat.get(item.product?.toString()));
                const cle = `${item.product}|${item.color || ''}|${item.size || ''}`;

                const g = groupes.get(cle) || {
                    nom: item.name || 'Article',
                    image: item.image || null,
                    couleur: item.color || null,
                    taille: item.size || null,
                    quantite: 0,
                    montantReverse: 0,
                    derniereVente: order.createdAt,
                };
                g.quantite += quantite;
                g.montantReverse += montant;
                if (new Date(order.createdAt) > new Date(g.derniereVente)) g.derniereVente = order.createdAt;
                groupes.set(cle, g);

                quantiteTotale += quantite;
                montantTotal += montant;
            }
        }

        const articles = [...groupes.values()].sort((a, b) => b.quantite - a.quantite);
        const joursListe = [...jours.entries()].map(([jour, quantite]) => ({ jour, quantite }));
        res.json({ success: true, articles, quantiteTotale, montantTotal, jours: joursListe });
    } catch (error) {
        console.error('Erreur getMesVentes:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// ══════════════════════════════════════════════════════════════════════
//  BANNIÈRES DE LA VITRINE
// ══════════════════════════════════════════════════════════════════════

const televerserImage = (buffer) =>
    new Promise((resolve, reject) => {
        const flux = cloudinary.uploader.upload_stream(
            { resource_type: 'image', folder: 'boutiques/bannieres' },
            (erreur, resultat) => (erreur ? reject(erreur) : resolve(resultat))
        );
        flux.end(buffer);
    });

const supprimerImage = async (publicId) => {
    if (!publicId) return;
    try {
        await cloudinary.uploader.destroy(publicId);
    } catch (erreur) {
        // Une image orpheline sur Cloudinary ne doit pas empêcher la
        // suppression de la bannière côté base.
        console.log('Erreur suppression image bannière:', erreur.message);
    }
};

// Le lien vers un article n'est accepté que s'il appartient à CETTE boutique :
// sinon un commerçant pourrait faire pointer sa bannière vers l'article d'un
// concurrent.
const resoudreProduitLie = async (produitId, boutiqueId) => {
    if (!produitId) return { ok: true, valeur: null };
    if (!mongoose.isValidObjectId(produitId)) {
        return { ok: false, message: 'Article invalide' };
    }
    const existe = await Product.exists({ _id: produitId, boutiqueId });
    if (!existe) {
        return { ok: false, message: "Cet article n'appartient pas à votre boutique" };
    }
    return { ok: true, valeur: produitId };
};

// GET /api/commercant/bannieres
export const getMesBannieres = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) {
            return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });
        }
        const bannieres = await BoutiqueBanniere.find({ boutiqueId })
            .sort({ emplacement: 1, ordre: 1, createdAt: -1 })
            .lean();
        res.json({ success: true, bannieres, maximum: MAX_BANNIERES });
    } catch (error) {
        console.error('Erreur getMesBannieres:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/commercant/bannieres  (multipart, champ "image")
export const addMaBanniere = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) {
            return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });
        }
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Ajoutez une image pour la bannière' });
        }

        const total = await BoutiqueBanniere.countDocuments({ boutiqueId });
        if (total >= MAX_BANNIERES) {
            return res.status(400).json({
                success: false,
                message: `Vous pouvez avoir ${MAX_BANNIERES} bannières au maximum. Supprimez-en une pour en ajouter.`,
            });
        }

        const { titre, sousTitre, emplacement, produitId } = req.body;
        if (emplacement && !EMPLACEMENTS.includes(emplacement)) {
            return res.status(400).json({ success: false, message: 'Emplacement invalide' });
        }

        const lien = await resoudreProduitLie(produitId, boutiqueId);
        if (!lien.ok) return res.status(400).json({ success: false, message: lien.message });

        const image = await televerserImage(req.file.buffer);

        const banniere = await BoutiqueBanniere.create({
            boutiqueId,
            image: image.secure_url,
            publicId: image.public_id,
            titre: assainirTexte(titre || '').slice(0, 80),
            sousTitre: assainirTexte(sousTitre || '').slice(0, 160),
            emplacement: emplacement || 'haut',
            produitId: lien.valeur,
            ordre: total,
            actif: true,
        });

        res.status(201).json({ success: true, message: 'Bannière ajoutée', banniere });
    } catch (error) {
        console.error('Erreur addMaBanniere:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// PATCH /api/commercant/bannieres/:id  (multipart, image optionnelle)
export const updateMaBanniere = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        const { id } = req.params;
        if (!boutiqueId || !mongoose.isValidObjectId(id)) {
            return res.status(400).json({ success: false, message: 'Requête invalide' });
        }

        // Cloisonnement : la recherche porte sur l'id ET la boutique.
        const banniere = await BoutiqueBanniere.findOne({ _id: id, boutiqueId });
        if (!banniere) {
            return res.status(404).json({ success: false, message: 'Bannière introuvable' });
        }

        const { titre, sousTitre, emplacement, produitId, actif, ordre } = req.body;

        if (emplacement !== undefined) {
            if (!EMPLACEMENTS.includes(emplacement)) {
                return res.status(400).json({ success: false, message: 'Emplacement invalide' });
            }
            banniere.emplacement = emplacement;
        }
        if (titre !== undefined) banniere.titre = assainirTexte(titre).slice(0, 80);
        if (sousTitre !== undefined) banniere.sousTitre = assainirTexte(sousTitre).slice(0, 160);
        if (actif !== undefined) banniere.actif = actif === true || actif === 'true';
        if (ordre !== undefined && Number.isFinite(Number(ordre))) banniere.ordre = Number(ordre);

        if (produitId !== undefined) {
            const lien = await resoudreProduitLie(produitId, boutiqueId);
            if (!lien.ok) return res.status(400).json({ success: false, message: lien.message });
            banniere.produitId = lien.valeur;
        }

        if (req.file) {
            const ancienPublicId = banniere.publicId;
            const image = await televerserImage(req.file.buffer);
            banniere.image = image.secure_url;
            banniere.publicId = image.public_id;
            await supprimerImage(ancienPublicId);
        }

        await banniere.save();
        res.json({ success: true, message: 'Bannière mise à jour', banniere });
    } catch (error) {
        console.error('Erreur updateMaBanniere:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// DELETE /api/commercant/bannieres/:id
export const deleteMaBanniere = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        const { id } = req.params;
        if (!boutiqueId || !mongoose.isValidObjectId(id)) {
            return res.status(400).json({ success: false, message: 'Requête invalide' });
        }

        const banniere = await BoutiqueBanniere.findOneAndDelete({ _id: id, boutiqueId });
        if (!banniere) {
            return res.status(404).json({ success: false, message: 'Bannière introuvable' });
        }
        await supprimerImage(banniere.publicId);

        res.json({ success: true, message: 'Bannière supprimée' });
    } catch (error) {
        console.error('Erreur deleteMaBanniere:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// ══════════════════════════════════════════════════════════════════════
//  ROUTES PUBLIQUES (vitrine côté client)
// ══════════════════════════════════════════════════════════════════════

// GET /api/commercant/vitrine/:boutiqueId/bannieres — Public
export const getBannieresVitrine = async (req, res) => {
    try {
        const { boutiqueId } = req.params;
        if (!mongoose.isValidObjectId(boutiqueId)) {
            return res.status(404).json({ success: false, message: 'Boutique non trouvée' });
        }

        // Une boutique suspendue (ou dont le compte n'est plus actif) n'existe
        // pas côté vitrine : ses bannières non plus.
        const suspendues = await getIdsBoutiquesSuspendues();
        if (suspendues.includes(boutiqueId)) {
            return res.json({ success: true, bannieres: [] });
        }

        const bannieres = await BoutiqueBanniere.find({ boutiqueId, actif: true })
            .sort({ ordre: 1, createdAt: -1 })
            .select('image titre sousTitre emplacement produitId')
            .lean();

        // Le lien n'est conservé que si l'article est toujours en vente : une
        // bannière qui mène à une page « introuvable » est pire que pas de lien.
        const idsProduits = bannieres.map((b) => b.produitId).filter(Boolean);
        const produitsValides = idsProduits.length
            ? await Product.find({
                _id: { $in: idsProduits },
                boutiqueId,
                isArchived: { $ne: true },
                inStock: true,
            }).select('_id').lean()
            : [];
        const valides = new Set(produitsValides.map((p) => p._id.toString()));

        res.json({
            success: true,
            bannieres: bannieres.map((b) => ({
                _id: b._id,
                image: b.image,
                titre: b.titre,
                sousTitre: b.sousTitre,
                emplacement: b.emplacement,
                produitId: b.produitId && valides.has(b.produitId.toString()) ? b.produitId : null,
            })),
        });
    } catch (error) {
        console.error('Erreur getBannieresVitrine:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/commercant/boutiques-publiques — Public
//
// Liste courte {_id, nom, logo} des boutiques visibles. Sert à afficher la
// mention « Vendu par … » sur les cartes article sans alourdir le catalogue
// ni exposer quoi que ce soit d'interne.
export const getBoutiquesPubliques = async (req, res) => {
    try {
        const suspendues = await getIdsBoutiquesSuspendues();
        const boutiques = await Boutique.find({ _id: { $nin: suspendues } })
            .select('nom logo')
            .sort('nom')
            .lean();

        // Nombre d'articles en vente, pour la page « Boutiques ».
        const comptes = await Product.aggregate([
            { $match: { boutiqueId: { $in: boutiques.map((b) => b._id) }, inStock: true, isArchived: { $ne: true } } },
            { $group: { _id: '$boutiqueId', n: { $sum: 1 } } },
        ]);
        const parBoutique = new Map(comptes.map((c) => [String(c._id), c.n]));
        res.json({
            success: true,
            boutiques: boutiques.map((b) => ({ ...b, nbArticles: parBoutique.get(String(b._id)) || 0 })),
        });
    } catch (error) {
        console.error('Erreur getBoutiquesPubliques:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// ══════════════════════════════════════════════════════════════════════
//  CATÉGORIES DE LA BOUTIQUE (« rayons »)
//  Le commerçant crée ses propres catégories et y range ses articles.
// ══════════════════════════════════════════════════════════════════════

const MAX_RAYONS = 20;

// GET /api/commercant/rayons — catégories + articles (id, nom, photo, rangement)
export const getMesRayons = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });

        const [rayons, produits] = await Promise.all([
            BoutiqueRayon.find({ boutiqueId }).sort('ordre createdAt').lean(),
            Product.find({ boutiqueId, isArchived: { $ne: true } }).select('name image rayonId').sort('name').lean(),
        ]);
        res.json({
            success: true,
            maximum: MAX_RAYONS,
            rayons,
            produits: produits.map((p) => ({ _id: p._id, name: p.name, image: p.image?.[0] || null, rayonId: p.rayonId || null })),
        });
    } catch (error) {
        console.error('Erreur getMesRayons:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/commercant/rayons — { nom } + image facultative
export const addMonRayon = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        if (!boutiqueId) return res.status(400).json({ success: false, message: 'Aucune boutique associée à ce compte' });

        const nom = assainirTexte(req.body.nom || '').trim().slice(0, 40);
        if (!nom) return res.status(400).json({ success: false, message: 'Donnez un nom à la catégorie' });

        const total = await BoutiqueRayon.countDocuments({ boutiqueId });
        if (total >= MAX_RAYONS) {
            return res.status(400).json({ success: false, message: `${MAX_RAYONS} catégories au maximum` });
        }
        const doublon = await BoutiqueRayon.exists({ boutiqueId, nom: new RegExp(`^${nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
        if (doublon) return res.status(400).json({ success: false, message: 'Cette catégorie existe déjà' });

        let image = null;
        if (req.file) image = await televerserImage(req.file.buffer);

        const rayon = await BoutiqueRayon.create({
            boutiqueId, nom, ordre: total,
            image: image?.secure_url || null, publicId: image?.public_id || null,
        });
        res.status(201).json({ success: true, message: 'Catégorie créée', rayon });
    } catch (error) {
        console.error('Erreur addMonRayon:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// PATCH /api/commercant/rayons/:id — nom et/ou photo
export const updateMonRayon = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        const rayon = await BoutiqueRayon.findOne({ _id: req.params.id, boutiqueId });
        if (!rayon) return res.status(404).json({ success: false, message: 'Catégorie introuvable' });

        if (typeof req.body.nom === 'string') {
            const nom = assainirTexte(req.body.nom).trim().slice(0, 40);
            if (!nom) return res.status(400).json({ success: false, message: 'Donnez un nom à la catégorie' });
            rayon.nom = nom;
        }
        if (req.file) {
            const ancienne = rayon.publicId;
            const image = await televerserImage(req.file.buffer);
            rayon.image = image.secure_url;
            rayon.publicId = image.public_id;
            await supprimerImage(ancienne);
        }
        await rayon.save();
        res.json({ success: true, message: 'Catégorie mise à jour', rayon });
    } catch (error) {
        console.error('Erreur updateMonRayon:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// DELETE /api/commercant/rayons/:id — les articles restent, simplement non rangés
export const deleteMonRayon = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        const rayon = await BoutiqueRayon.findOneAndDelete({ _id: req.params.id, boutiqueId });
        if (!rayon) return res.status(404).json({ success: false, message: 'Catégorie introuvable' });
        await Product.updateMany({ boutiqueId, rayonId: rayon._id }, { $set: { rayonId: null } });
        await supprimerImage(rayon.publicId);
        res.json({ success: true, message: 'Catégorie supprimée' });
    } catch (error) {
        console.error('Erreur deleteMonRayon:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};

// PUT /api/commercant/rayons/:id/articles — { produitIds: [...] }
// Liste COMPLÈTE des articles de la catégorie : ceux qui y étaient et ne sont
// plus cochés sont désassignés. Un article n'a qu'une catégorie : le cocher
// ici le retire de l'ancienne.
export const setArticlesDuRayon = async (req, res) => {
    try {
        const boutiqueId = boutiqueDuCommercant(req);
        const rayon = await BoutiqueRayon.findOne({ _id: req.params.id, boutiqueId }).lean();
        if (!rayon) return res.status(404).json({ success: false, message: 'Catégorie introuvable' });

        const ids = (Array.isArray(req.body.produitIds) ? req.body.produitIds : [])
            .filter((i) => mongoose.isValidObjectId(i));

        await Product.updateMany({ boutiqueId, rayonId: rayon._id, _id: { $nin: ids } }, { $set: { rayonId: null } });
        // Le filtre boutiqueId empêche de ranger l'article d'une autre boutique.
        await Product.updateMany({ boutiqueId, _id: { $in: ids } }, { $set: { rayonId: rayon._id } });
        res.json({ success: true, message: 'Articles rangés' });
    } catch (error) {
        console.error('Erreur setArticlesDuRayon:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
};