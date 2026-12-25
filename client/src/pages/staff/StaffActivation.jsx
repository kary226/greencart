import React, { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { User, Lock, Copy, Smartphone, ShieldCheck, Eye, EyeOff } from 'lucide-react'
import { useAppContext } from '../../context/AppContext'

// Page d'activation d'un compte (lien reçu par email après invitation).
// Étape 1 : choisir son nom et son mot de passe.
// Étape 2 : brancher l'application d'authentification (code à 6 chiffres
// demandé à chaque connexion). Cette étape ne s'affiche qu'une seule fois.
const ACCUEIL = {
    commercant: '/commercant/dashboard',
    livreur: '/livreur/mes-livraisons',
    assistant_shein: '/assistant/conversations',
}

const StaffActivation = () => {
    const { axios } = useAppContext()
    const { token } = useParams()
    const navigate = useNavigate()
    const [nom, setNom] = useState('')
    const [password, setPassword] = useState('')
    const [voir, setVoir] = useState(false)
    const [loading, setLoading] = useState(false)
    const [erreur, setErreur] = useState('')
    const [resultat, setResultat] = useState(null)

    const valider = async (e) => {
        e.preventDefault()
        setErreur('')
        if (password.length < 8) return setErreur('Le mot de passe doit contenir au moins 8 caractères.')
        setLoading(true)
        try {
            const { data } = await axios.post(`/api/staff/activation/${token}`, { nom: nom.trim(), password })
            if (data.success) setResultat(data)
            else setErreur(data.message || 'Activation impossible.')
        } catch (err) {
            setErreur(err.response?.data?.message || 'Activation impossible. Réessayez.')
        } finally {
            setLoading(false)
        }
    }

    const copier = async () => {
        try {
            await navigator.clipboard.writeText(resultat.totpSetup.secret)
            toast.success('Clé copiée')
        } catch {
            toast.error('Copie impossible, notez la clé à la main')
        }
    }

    const continuer = () => {
        navigate(ACCUEIL[resultat.staffUser?.role] || '/staff/login', { replace: true })
    }

    const cadre = 'fixed inset-0 z-[100] overflow-auto bg-gradient-to-br from-ink-50 to-ink-100 flex items-start sm:items-center justify-center px-4 py-8'
    const champ = 'w-full pl-10 pr-3 py-3 border border-ink-200 rounded-xl text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ramses-500'

    if (resultat) {
        const { secret, otpauthUrl } = resultat.totpSetup
        return (
            <div className={cadre}>
                <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6">
                    <div className="w-14 h-14 bg-ok-50 rounded-full flex items-center justify-center mx-auto mb-3">
                        <ShieldCheck size={28} className="text-ok-500" />
                    </div>
                    <h1 className="text-xl font-bold text-ink-900 text-center">Compte activé</h1>
                    <p className="text-sm text-ink-500 text-center mt-1 mb-5">
                        Dernière étape : activez le code de sécurité. Il vous sera demandé à chaque connexion.
                    </p>

                    <ol className="space-y-4 text-sm text-ink-700">
                        <li>
                            <p className="font-medium text-ink-900 mb-2">1. Installez une application d'authentification</p>
                            <p className="text-ink-500">Google Authenticator ou Authy, gratuites sur votre téléphone.</p>
                        </li>
                        <li>
                            <p className="font-medium text-ink-900 mb-2">2. Ajoutez votre compte</p>
                            <a
                                href={otpauthUrl}
                                className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-ramses-600 !text-white font-semibold"
                            >
                                <Smartphone size={18} /> Ouvrir mon application
                            </a>
                            <p className="text-ink-500 mt-3 mb-1">Si le bouton ne fait rien, choisissez « Saisir une clé » dans l'application et collez :</p>
                            <div className="flex items-center gap-2 bg-ink-50 rounded-xl p-3">
                                <code className="flex-1 break-all text-xs font-mono text-ink-900">{secret}</code>
                                <button onClick={copier} type="button" className="p-2 rounded-lg bg-white border border-ink-200" aria-label="Copier la clé">
                                    <Copy size={16} />
                                </button>
                            </div>
                        </li>
                        <li>
                            <p className="font-medium text-ink-900">3. Gardez cette clé en lieu sûr</p>
                            <p className="text-ink-500 mt-1">Elle ne sera plus affichée. Le code à 6 chiffres change toutes les 30 secondes.</p>
                        </li>
                    </ol>

                    <button onClick={continuer} className="w-full mt-6 py-3 bg-ink-900 text-white rounded-xl font-semibold">
                        C'est fait, continuer
                    </button>
                </div>
            </div>
        )
    }

    return (
        <div className={cadre}>
            <div className="w-full max-w-md">
                <div className="text-center mb-6">
                    <h1 className="text-2xl font-bold text-ink-900">RAMCI<span className="text-ramses-600">.ci</span></h1>
                    <p className="text-sm text-ink-500 mt-1">Activez votre compte</p>
                </div>
                <form onSubmit={valider} className="bg-white rounded-2xl shadow-xl p-6 space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-ink-700 mb-1">Votre nom</label>
                        <div className="relative">
                            <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                            <input value={nom} onChange={(e) => setNom(e.target.value)} required minLength={2} autoComplete="name" className={champ} placeholder="Nom et prénom" />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-ink-700 mb-1">Choisissez un mot de passe</label>
                        <div className="relative">
                            <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                            <input
                                type={voir ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                minLength={8}
                                autoComplete="new-password"
                                className={`${champ} pr-10`}
                                placeholder="8 caractères minimum"
                            />
                            <button type="button" onClick={() => setVoir(!voir)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400" aria-label="Afficher le mot de passe">
                                {voir ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>
                    {erreur && <p className="text-sm text-ramses-700 bg-ramses-50 rounded-xl px-3 py-2">{erreur}</p>}
                    <button disabled={loading} className="w-full py-3 bg-ramses-600 text-white rounded-xl font-semibold disabled:opacity-60">
                        {loading ? 'Activation…' : 'Activer mon compte'}
                    </button>
                </form>
            </div>
        </div>
    )
}

export default StaffActivation