import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import BoutiqueIndisponible from './BoutiqueIndisponible';
import StockModal from './StockModal';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import {
    Package, Loader2, Search, ChevronLeft, ChevronRight, X, Boxes, EyeOff, Eye,
} from 'lucide-react';

// Mes articles — le commerçant voit ce que l'admin a mis en ligne pour sa
// boutique : photo, nom, catégorie, quantités, variantes. AUCUN prix.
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
    const { boutique, boutiqueEnCours, erreurBoutique, rechargerBoutique } = useOutletContext();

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

    return (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            <div className="mb-6">
                <h1 className="font-display text-2xl font-semibold text-ink-900">Mes articles</h1>
                <p className="text-sm text-ink-400">{totalItems} article{totalItems > 1 ? 's' : ''} dans votre boutique</p>
            </div>

            {boutique && boutique.statut !== 'suspendue' && (
                <div className="mb-6 rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm">
                    <p className="font-medium text-ink-800">C'est le stock de votre boutique physique</p>
                    <p className="text-ink-500 mt-0.5">
                        Les articles sont mis en ligne par RAMCI. Quand vous vendez en magasin, baissez la quantité ici ;
                        pour un article que vous ne voulez plus proposer, retirez-le de la vente.
                    </p>
                </div>
            )}

            <div className="bg-white rounded-2xl border border-ink-200 p-4 mb-6">
                <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                        <input
                            type="text" placeholder="Rechercher un article..."
                            value={searchTerm}
                            onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                            className="w-full pl-9 pr-3 py-2.5 border border-ink-200 rounded-xl text-sm outline-none focus:border-ramses-500 focus:ring-1 focus:ring-ramses-500"
                        />
                    </div>
                    <select
                        value={filterCategory}
                        onChange={(e) => { setFilterCategory(e.target.value); setPage(1); }}
                        className="px-3 py-2.5 border border-ink-200 rounded-xl text-sm outline-none focus:border-ramses-500 focus:ring-1 focus:ring-ramses-500"
                    >
                        <option value="">Toutes les catégories</option>
                        {categories.map((cat) => <option key={cat._id} value={cat.name}>{cat.name}</option>)}
                    </select>
                    {(searchTerm || filterCategory) && (
                        <button onClick={clearFilters} className="p-2.5 text-ink-400 hover:text-ink-600 rounded-xl hover:bg-ink-100 transition" aria-label="Effacer les filtres">
                            <X size={18} />
                        </button>
                    )}
                </div>
            </div>

            {(loading || boutiqueEnCours) ? (
                <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ramses-600" size={32} /></div>
            ) : !boutique ? (
                <BoutiqueIndisponible erreur={erreurBoutique} onRetry={rechargerBoutique} />
            ) : produits.length === 0 ? (
                <div className="bg-white rounded-2xl border border-ink-200 p-14 text-center">
                    <Package className="mx-auto text-ink-300 mb-3" size={40} />
                    <h3 className="text-base font-medium text-ink-800">Aucun article</h3>
                    <p className="text-sm text-ink-400 mt-1">
                        {searchTerm || filterCategory
                            ? 'Aucun article ne correspond à votre recherche.'
                            : "Aucun article n'est encore rattaché à votre boutique."}
                    </p>
                    {!searchTerm && !filterCategory && (
                        <p className="text-xs text-ink-400 mt-2">RAMCI y ajoutera vos articles : ils apparaîtront ici.</p>
                    )}
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {produits.map((product) => {
                            const total = quantiteTotale(product);
                            const retire = !product.inStock && total > 0;
                            const rupture = total === 0;
                            const variantes = product.variants || [];

                            return (
                                <div
                                    key={product._id}
                                    className={`bg-white rounded-2xl border border-ink-200 overflow-hidden flex flex-col ${!product.inStock ? 'opacity-90' : ''}`}
                                >
                                    <div className="flex gap-3 p-3">
                                        <div className="relative w-24 h-24 rounded-xl bg-ink-50 overflow-hidden shrink-0">
                                            {product.image?.[0] ? (
                                                <img
                                                    src={getPresetImageUrl(product.image[0], 'card')}
                                                    alt={product.name}
                                                    className={`w-full h-full object-cover ${!product.inStock ? 'grayscale' : ''}`}
                                                    loading="lazy"
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-ink-300"><Package size={26} /></div>
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm font-semibold text-ink-900 line-clamp-2">{product.name}</p>
                                            <p className="text-xs text-ink-400 mt-0.5 truncate">
                                                {product.categories?.join(', ') || 'Sans catégorie'}
                                            </p>
                                            <span className={`inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                                retire ? 'bg-ink-100 text-ink-500'
                                                    : rupture ? 'bg-ramses-100 text-ramses-700'
                                                    : total <= 5 ? 'bg-warn-50 text-warn-500'
                                                    : 'bg-ok-50 text-ok-500'
                                            }`}>
                                                {retire ? 'Retiré de la vente' : rupture ? 'Rupture' : `${total} en stock`}
                                            </span>
                                        </div>
                                    </div>

                                    {variantes.length > 0 && (
                                        <div className="px-3 pb-3 flex flex-wrap gap-1.5">
                                            {variantes.slice(0, 4).map((v, i) => (
                                                <span
                                                    key={`${v.color ?? ''}-${v.size ?? ''}-${i}`}
                                                    className="inline-flex items-center gap-1.5 text-[11px] text-ink-600 bg-ink-50 border border-ink-100 rounded-full px-2 py-0.5"
                                                >
                                                    <span
                                                        className="w-2.5 h-2.5 rounded-full border border-ink-200 shrink-0"
                                                        style={{ backgroundColor: v.colorCode || '#000' }}
                                                    />
                                                    {[v.color, v.size].filter(Boolean).join(' / ') || 'Standard'}
                                                    <strong className="text-ink-800">{v.stock ?? 0}</strong>
                                                </span>
                                            ))}
                                            {variantes.length > 4 && (
                                                <span className="text-[11px] text-ink-400 self-center">+{variantes.length - 4}</span>
                                            )}
                                        </div>
                                    )}

                                    <div className="mt-auto grid grid-cols-2 gap-2 p-3 pt-0">
                                        <button
                                            onClick={() => setProduitStock(product)}
                                            className="flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-ramses-600 hover:bg-ramses-700 rounded-xl py-2.5 transition"
                                        >
                                            <Boxes size={14} /> Quantités
                                        </button>
                                        <button
                                            onClick={() => basculerVente(product)}
                                            disabled={basculeEnCours === product._id}
                                            className="flex items-center justify-center gap-1.5 text-xs font-medium text-ink-700 bg-ink-50 hover:bg-ink-100 border border-ink-200 rounded-xl py-2.5 transition disabled:opacity-50"
                                        >
                                            {basculeEnCours === product._id ? (
                                                <Loader2 size={14} className="animate-spin" />
                                            ) : product.inStock ? (
                                                <><EyeOff size={14} /> Retirer</>
                                            ) : (
                                                <><Eye size={14} /> Remettre en vente</>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {totalPages > 1 && (
                        <div className="flex items-center justify-between mt-6">
                            <p className="text-sm text-ink-400">Page {page} sur {totalPages}</p>
                            <div className="flex gap-1">
                                <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="p-2 rounded-xl border border-ink-200 hover:bg-ink-50 disabled:opacity-50 transition" aria-label="Page précédente"><ChevronLeft size={18} /></button>
                                <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-2 rounded-xl border border-ink-200 hover:bg-ink-50 disabled:opacity-50 transition" aria-label="Page suivante"><ChevronRight size={18} /></button>
                            </div>
                        </div>
                    )}
                </>
            )}

            {produitStock && (
                <StockModal
                    product={produitStock}
                    onClose={() => setProduitStock(null)}
                    onSaved={loadProduits}
                />
            )}
        </div>
    );
};

export default Produits;