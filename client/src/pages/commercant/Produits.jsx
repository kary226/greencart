import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import StockModal from './StockModal';
import { Page, Carte, Chargement, GardeBoutique, Pastille, Vide, Bouton, classeChamp, fcfa } from './ui';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { Package, Search, X, Boxes, EyeOff, Eye, Loader2 } from 'lucide-react';

// Mes articles — le commerçant voit ce que l'admin a mis en ligne pour sa
// boutique : photo, nom, catégorie, quantités, variantes, et SON prix (le prix
// d'achat). Jamais le prix de vente ni la marge RAMCI.
//
// Il ne peut faire que deux choses, les deux liées à son stock réel en boutique :
//   - modifier les quantités (vente en magasin, réassort),
//   - retirer un article de la vente (ou le remettre).

const quantiteTotale = (p) => (
    p.variants?.length > 0
        ? p.variants.reduce((s, v) => s + (Number(v.stock) || 0), 0)
        : Number(p.stock) || 0
);

const Produits = () => {
    const { axios } = useAppContext();
    const ctx = useOutletContext();
    const { boutique } = ctx;

    const [loading, setLoading] = useState(true);
    const [produits, setProduits] = useState([]);
    const [produitStock, setProduitStock] = useState(null);
    const [basculeEnCours, setBasculeEnCours] = useState(null);
    const [totalItems, setTotalItems] = useState(0);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterCategory, setFilterCategory] = useState('');
    const [categories, setCategories] = useState([]);
    const [prix, setPrix] = useState({});

    useEffect(() => {
        if (!boutique) return;
        (async () => {
            try {
                const { data } = await axios.get('/api/commercant/prix');
                if (data.success) setPrix(data.prix || {});
            } catch (error) { console.error('Erreur chargement prix:', error); }
        })();
    }, [axios, boutique]);

    const loadProduits = useCallback(async () => {
        if (!boutique) { setLoading(false); return; }
        setLoading(true);
        try {
            const params = new URLSearchParams();
            params.append('page', page);
            params.append('limit', 12);
            // Périmètre obligatoire : sans ça, la liste renvoyée est le
            // catalogue entier (tous les autres vendeurs inclus).
            params.append('boutiqueId', boutique._id);
            if (searchTerm) params.append('search', searchTerm);
            if (filterCategory) params.append('category', filterCategory);

            const { data } = await axios.get(`/api/product/list?${params.toString()}`);
            if (data.success) {
                setProduits(data.products);
                setTotalItems(data.pagination?.totalProducts ?? data.products.length);
                setTotalPages(data.pagination?.totalPages || 1);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    }, [axios, boutique, page, searchTerm, filterCategory]);

    useEffect(() => { loadProduits(); }, [loadProduits]);

    useEffect(() => {
        (async () => {
            try {
                const { data } = await axios.get('/api/category/list');
                if (data.success) setCategories(data.categories || []);
            } catch (error) { console.error('Erreur chargement catégories:', error); }
        })();
    }, [axios]);

    const clearFilters = () => { setSearchTerm(''); setFilterCategory(''); setPage(1); };

    // Retirer de la vente / remettre en vente, sans ouvrir la modale.
    // Le serveur exige les quantités des variantes : on renvoie donc celles
    // déjà en base, inchangées.
    const basculerVente = async (product) => {
        const retirer = product.inStock;
        setBasculeEnCours(product._id);
        try {
            const corps = { id: product._id };
            if (product.variants?.length > 0) {
                corps.variants = product.variants.map((v) => ({
                    color: v.color, size: v.size, stock: Math.max(0, Number(v.stock) || 0),
                }));
            } else {
                corps.stock = Math.max(0, Number(product.stock) || 0);
            }
            if (retirer) corps.inStock = false;

            const { data } = await axios.post('/api/product/staff/stock', corps);
            if (data.success) {
                if (retirer) {
                    toast.success('Article retiré de la vente');
                } else if (data.product?.inStock) {
                    toast.success('Article remis en vente');
                } else {
                    toast.error("Quantité à 0 : ajoutez du stock pour le remettre en vente");
                }
                loadProduits();
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setBasculeEnCours(null);
        }
    };

    const suspendue = boutique?.statut === 'suspendue';

    return (
        <GardeBoutique ctx={ctx}>
            <Page titre="Articles">
                <p className="-mt-2 mb-4 text-[13px] text-ink-500">
                    Vendu en magasin ? Baissez la quantité ici.
                </p>

                <div className="flex gap-2 mb-4">
                    <div className="relative flex-1">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
                        <input
                            type="search" placeholder="Rechercher" value={searchTerm}
                            onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                            className={`${classeChamp} pl-10`}
                        />
                    </div>
                    <select
                        value={filterCategory}
                        onChange={(e) => { setFilterCategory(e.target.value); setPage(1); }}
                        className={`${classeChamp} w-auto max-w-[9.5rem]`}
                        aria-label="Catégorie"
                    >
                        <option value="">Toutes</option>
                        {categories.map((cat) => <option key={cat._id} value={cat.name}>{cat.name}</option>)}
                    </select>
                    {(searchTerm || filterCategory) && (
                        <button onClick={clearFilters} className="w-11 h-11 shrink-0 rounded-xl text-ink-400 hover:bg-ink-100 grid place-items-center" aria-label="Effacer les filtres">
                            <X size={18} />
                        </button>
                    )}
                </div>

                {loading ? <Chargement /> : produits.length === 0 ? (
                    <Carte>
                        <Vide
                            icone={Package}
                            titre="Aucun article"
                            texte={searchTerm || filterCategory ? 'Essayez une autre recherche.' : 'RAMCI ajoutera vos articles ici.'}
                        />
                    </Carte>
                ) : (
                    <>
                        <p className="text-xs text-ink-400 mb-2">{totalItems} article{totalItems > 1 ? 's' : ''}</p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {produits.map((product) => {
                                const total = quantiteTotale(product);
                                const retire = !product.inStock && total > 0;
                                const rupture = total === 0;
                                const variantes = product.variants || [];
                                return (
                                    <Carte key={product._id} className="p-3.5">
                                        <div className="flex gap-3">
                                            <div className="w-16 h-16 rounded-xl bg-ink-50 overflow-hidden shrink-0">
                                                {product.image?.[0] ? (
                                                    <img
                                                        src={getPresetImageUrl(product.image[0], 'card')} alt={product.name} loading="lazy"
                                                        className={`w-full h-full object-cover ${retire ? 'grayscale opacity-70' : ''}`}
                                                    />
                                                ) : (
                                                    <div className="w-full h-full grid place-items-center text-ink-300"><Package size={22} /></div>
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-medium leading-snug line-clamp-2">{product.name}</p>
                                                {prix[product._id] !== undefined && (
                                                    <p className="text-[13px] mt-0.5 text-ink-600">
                                                        {prix[product._id] > 0
                                                            ? <>Votre prix : <strong className="text-ink-900 tabular-nums">{fcfa(prix[product._id])}</strong></>
                                                            : 'Prix non renseigné'}
                                                    </p>
                                                )}
                                                <div className="mt-1.5">
                                                    {retire ? <Pastille ton="gris">Retiré</Pastille>
                                                        : rupture ? <Pastille ton="rouge">Rupture</Pastille>
                                                        : total <= 5 ? <Pastille ton="warn">{total} en stock</Pastille>
                                                        : <Pastille ton="ok">{total} en stock</Pastille>}
                                                </div>
                                            </div>
                                        </div>

                                        {variantes.length > 1 && (
                                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                                                {variantes.slice(0, 5).map((v, i) => (
                                                    <span key={`${v.color ?? ''}-${v.size ?? ''}-${i}`} className="inline-flex items-center gap-1.5 text-[11px] text-ink-600 bg-ink-50 rounded-full pl-1.5 pr-2 py-0.5">
                                                        <span className="w-2.5 h-2.5 rounded-full border border-ink-200" style={{ backgroundColor: v.colorCode || '#000' }} />
                                                        {[v.color, v.size].filter(Boolean).join(' / ') || 'Standard'}
                                                        <strong className="text-ink-900">{v.stock ?? 0}</strong>
                                                    </span>
                                                ))}
                                                {variantes.length > 5 && <span className="text-[11px] text-ink-400 self-center">+{variantes.length - 5}</span>}
                                            </div>
                                        )}

                                        <div className="mt-3 grid grid-cols-2 gap-2">
                                            <Bouton onClick={() => setProduitStock(product)} disabled={suspendue} className="h-10">
                                                <Boxes size={15} /> Quantités
                                            </Bouton>
                                            <Bouton
                                                variante="contour" className="h-10"
                                                onClick={() => basculerVente(product)}
                                                disabled={suspendue || basculeEnCours === product._id}
                                            >
                                                {basculeEnCours === product._id ? <Loader2 size={15} className="animate-spin" />
                                                    : product.inStock ? <EyeOff size={15} /> : <Eye size={15} />}
                                                {product.inStock ? 'Retirer' : 'Remettre'}
                                            </Bouton>
                                        </div>
                                    </Carte>
                                );
                            })}
                        </div>

                        {totalPages > 1 && (
                            <div className="flex items-center justify-between mt-4">
                                <Bouton variante="contour" className="h-10" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Précédent</Bouton>
                                <span className="text-xs text-ink-400">{page} / {totalPages}</span>
                                <Bouton variante="contour" className="h-10" disabled={page === totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Suivant</Bouton>
                            </div>
                        )}
                    </>
                )}

                {produitStock && (
                    <StockModal product={produitStock} onClose={() => setProduitStock(null)} onSaved={loadProduits} />
                )}
            </Page>
        </GardeBoutique>
    );
};

export default Produits;