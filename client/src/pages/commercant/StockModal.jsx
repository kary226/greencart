import React, { useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { Loader2, Minus, Plus } from 'lucide-react';
import { Feuille, Bouton } from './ui';

// Ajuster les quantités d'un article (vente en magasin, réassort).

const Compteur = ({ valeur, onChange }) => (
    <div className="flex items-center gap-1">
        <button type="button" onClick={() => onChange(String(Math.max(0, (Number(valeur) || 0) - 1)))}
            className="w-10 h-10 rounded-xl bg-ink-100 grid place-items-center hover:bg-ink-200 active:scale-95 transition" aria-label="Moins">
            <Minus size={16} />
        </button>
        <input
            type="number" inputMode="numeric" min="0" value={valeur}
            onChange={(e) => onChange(e.target.value)}
            className="w-14 h-10 text-center rounded-xl border border-ink-200 text-base sm:text-sm font-semibold tabular-nums outline-none focus:border-ramses-500 focus:ring-2 focus:ring-ramses-100"
        />
        <button type="button" onClick={() => onChange(String((Number(valeur) || 0) + 1))}
            className="w-10 h-10 rounded-xl bg-ink-100 grid place-items-center hover:bg-ink-200 active:scale-95 transition" aria-label="Plus">
            <Plus size={16} />
        </button>
    </div>
);

const StockModal = ({ product, onClose, onSaved }) => {
    const { axios } = useAppContext();
    const aDesVariantes = (product.variants?.length || 0) > 0;

    const [quantites, setQuantites] = useState(() => (product.variants || []).map((v) => String(v.stock ?? 0)));
    const [stockSimple, setStockSimple] = useState(String(product.stock ?? 0));
    // Pré-coché seulement si l'article a été retiré volontairement
    // (hors vente alors qu'il reste du stock) : un article tombé à 0 est aussi
    // « hors vente », le pré-cocher le laisserait masqué après un réassort.
    const [enRupture, setEnRupture] = useState(() => {
        const totalActuel = aDesVariantes
            ? product.variants.reduce((s, v) => s + (Number(v.stock) || 0), 0)
            : Number(product.stock) || 0;
        return !product.inStock && totalActuel > 0;
    });
    const [enregistrement, setEnregistrement] = useState(false);

    const total = useMemo(
        () => (aDesVariantes ? quantites.reduce((s, q) => s + (Number(q) || 0), 0) : Number(stockSimple) || 0),
        [aDesVariantes, quantites, stockSimple]
    );

    const enregistrer = async () => {
        setEnregistrement(true);
        try {
            const corps = { id: product._id, inStock: enRupture ? false : undefined };
            if (aDesVariantes) {
                corps.variants = product.variants.map((v, i) => ({
                    color: v.color, size: v.size, stock: Math.max(0, Number(quantites[i]) || 0),
                }));
            } else {
                corps.stock = Math.max(0, Number(stockSimple) || 0);
            }
            const { data } = await axios.post('/api/product/staff/stock', corps);
            if (data.success) {
                toast.success(data.message);
                onSaved?.();
                onClose();
            } else toast.error(data.message);
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setEnregistrement(false);
        }
    };

    return (
        <Feuille
            titre="Quantités"
            sousTitre={product.name}
            onClose={onClose}
            pied={(
                <div className="flex gap-2">
                    <Bouton variante="doux" onClick={onClose}>Annuler</Bouton>
                    <Bouton onClick={enregistrer} disabled={enregistrement} className="flex-1">
                        {enregistrement && <Loader2 size={16} className="animate-spin" />} Enregistrer
                    </Bouton>
                </div>
            )}
        >
            <div className="space-y-3">
                {aDesVariantes ? product.variants.map((v, i) => (
                    <div key={`${v.color ?? ''}-${v.size ?? ''}-${i}`} className="flex items-center gap-3">
                        <span className="w-3 h-3 rounded-full border border-ink-200 shrink-0" style={{ backgroundColor: v.colorCode || '#000' }} />
                        <span className="flex-1 min-w-0 text-sm truncate">{[v.color, v.size].filter(Boolean).join(' / ') || 'Standard'}</span>
                        <Compteur valeur={quantites[i]} onChange={(val) => setQuantites((p) => p.map((q, k) => (k === i ? val : q)))} />
                    </div>
                )) : (
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-sm">En stock</span>
                        <Compteur valeur={stockSimple} onChange={setStockSimple} />
                    </div>
                )}

                <div className="flex items-center justify-between text-sm pt-3 border-t border-ink-100">
                    <span className="text-ink-500">Total</span>
                    <span className="font-semibold tabular-nums">{total}</span>
                </div>

                <label className="flex items-center gap-3 rounded-xl bg-ink-50 px-3.5 py-3 cursor-pointer">
                    <input type="checkbox" checked={enRupture} onChange={(e) => setEnRupture(e.target.checked)} className="w-4 h-4 rounded accent-ramses-600" />
                    <span className="text-sm">Retirer de la vente</span>
                </label>
            </div>
        </Feuille>
    );
};

export default StockModal;