// Prépare Airtable pour la synchro : crée les colonnes qui manquent.
//
// Utilisation :
//   cd server
//   node scripts/airtableSetup.js              ESSAI À BLANC : montre ce qui manque, ne change rien
//   node scripts/airtableSetup.js --appliquer  crée ce qui manque
//
// Ne modifie, ne renomme et ne supprime JAMAIS une colonne existante.
//
// Il faut un jeton Airtable avec, en plus de ses droits actuels (lire et écrire
// les enregistrements), « schema.bases:read » et « schema.bases:write » :
//   airtable.com/create/tokens  →  votre jeton  →  Scopes  →  ajouter ces deux droits.
// Sans eux, le script affiche la liste des colonnes à créer à la main.

import 'dotenv/config';
import { configurerAirtable, checklistManuelle } from '../services/airtableConfiguration.js';

const appliquer = process.argv.includes('--appliquer');

const token = process.env.AIRTABLE_TOKEN;
const baseId = process.env.AIRTABLE_BASE_ID;
const tableIds = {
    produits: process.env.AIRTABLE_TABLE_ID || null,
    variantes: process.env.AIRTABLE_VARIANTS_TABLE_ID || null,
    ventes: process.env.AIRTABLE_MONTHLY_TABLE_ID || null,
};

if (!token || !baseId || !tableIds.produits) {
    console.error('❌ Il manque AIRTABLE_TOKEN, AIRTABLE_BASE_ID ou AIRTABLE_TABLE_ID dans le fichier .env.');
    process.exit(1);
}

console.log(appliquer
    ? '🔧 Création des colonnes manquantes dans Airtable…\n'
    : '👀 ESSAI À BLANC — rien n\'est modifié. Ajoutez --appliquer pour créer ce qui manque.\n');

try {
    const resultat = await configurerAirtable({ token, baseId, tableIds, appliquer, apiUrl: process.env.AIRTABLE_API_URL || undefined });

    let aFaire = 0;
    for (const t of resultat.tables) {
        console.log(`━━ ${t.libelle}${t.id ? ` (${t.id})` : ''}`);
        if (t.note) console.log(`   ${t.note}`);
        if (t.existe && t.presentes > 0) console.log(`   ✅ ${t.presentes} colonne(s) déjà présente(s)`);
        if (t.creees.length) console.log(`   ➕ créée(s) : ${t.creees.join(', ')}`);
        if (t.manquantes.length) {
            aFaire += t.manquantes.length;
            console.log(`   ⚠️  manquante(s) : ${t.manquantes.join(', ')}`);
        }
        t.incompatibles.forEach((c) => console.log(`   ❌ « ${c.nom} » est une colonne calculée (${c.type}) : la synchro ne peut pas y écrire. Transformez-la en colonne normale.`));
        t.echecs.forEach((c) => console.log(`   ❌ ${c.nom} : ${c.message}`));
        console.log('');
    }

    if (resultat.tableVentesCreee) {
        console.log('📌 La table « Ventes mensuelles » a été créée. AJOUTEZ cette ligne dans votre fichier .env :');
        console.log(`   AIRTABLE_MONTHLY_TABLE_ID=${resultat.tableVentesCreee.id}\n`);
    }
    if (!appliquer && aFaire > 0) console.log('➡️  Relancez avec --appliquer pour créer les colonnes manquantes.');
    if (appliquer && aFaire === 0 && !resultat.tables.some((t) => t.echecs.length)) console.log('🎉 Airtable est prêt.');
} catch (e) {
    console.error(`❌ ${e.message}\n`);
    if (e.code === 'META_NON_AUTORISEE') {
        console.log('Deux solutions :');
        console.log('  1) ajouter « schema.bases:read » et « schema.bases:write » à votre jeton (airtable.com/create/tokens), puis relancer ;');
        console.log('  2) créer les colonnes à la main, d\'après cette liste :\n');
        for (const [cle, libelle] of [['produits', 'Produits'], ['variantes', 'Variantes'], ['ventes', 'Ventes mensuelles (facultatif)']]) {
            console.log(`── ${libelle}`);
            checklistManuelle(cle).forEach((c) => console.log(`   • ${c.nom}  —  ${c.type}`));
            console.log('');
        }
    }
    process.exit(1);
}