/* Feuille de route IA pour Melanion : contenu (FR/EN) et rendu de la page.
   Faits publics datés et sourcés ; tout le reste est présenté comme une proposition ou une estimation. */
"use strict";

const FEUILLE = {
  fr: {
    titre: "Feuille de route IA pour Melanion",
    sousTitre: "Ce qui est déjà fait, ce que je lancerais ensuite, et ce que je livrerais pendant un stage de mars à août 2027.",
    auteur: "Ismael Aqouar · CY Tech, Mathématiques appliquées et finance · décembre 2026",
    imprimer: "Version PDF",
    these: {
      titre: "La thèse en une phrase",
      texte: "Melanion a une expertise rare (options, volatilité, bitcoin) et une équipe réduite. L'IA ne doit pas remplacer cette expertise : elle doit lever ce qui la limite, le temps passé à collecter, rédiger, vérifier et répondre, pour qu'une petite équipe fasse le travail d'une grande.",
    },
    constat: {
      titre: "Melanion aujourd'hui (sources publiques)",
      items: [
        ["Société de gestion agréée AMF", "GP-13000020, fondée en 2013 à Paris par Jad Comair."],
        ["Fonds alternatifs", "Melanion Volatility et Melanion Alpha, primés aux Hedge Fund Journal Performance Awards 2026."],
        ["ETF actions bitcoin", "Premier ETF UCITS européen sur les actions liées au bitcoin (2021). Encours d'environ 7,7 M€ au 6 août 2026 ; indice revu chaque trimestre (revue du 20 mars 2026)."],
        ["Trésorerie bitcoin (BTOC)", "50 M€ annoncés en septembre 2025 pour une trésorerie en bitcoin sur le bilan de la société, sans levier, avec l'objectif de proposer ensuite le modèle à d'autres entreprises privées."],
        ["Déjà un usage de l'IA", "Le défi m'a été envoyé par un agent de correspondance IA qui se présente comme tel et renvoie les décisions à des humains."],
      ],
      contexte: {
        titre: "Le contexte qui rend 2027 particulier",
        items: [
          "Règlement ANC 2026-01 : à partir des exercices ouverts en 2027, le bitcoin détenu est réévalué à chaque clôture ; une baisse crée une provision qui réduit les fonds propres.",
          "AMF (février 2026) : 90 % des acteurs interrogés utilisent l'IA ou prévoient de le faire dans les 12 mois ; 72 % ont une politique de gouvernance de l'IA. La gouvernance et le contrôle des risques seront suivis en supervision.",
          "AI Act : les obligations des systèmes « à haut risque » de l'annexe III sont reportées au 2 décembre 2027 (règlement Omnibus IA, adopté en 2026).",
        ],
      },
    },
    principes: {
      titre: "Cinq règles pour tous les chantiers",
      items: [
        ["Un humain signe tout ce qui sort", "Client, régulateur, marché : l'IA prépare, une personne nommée valide."],
        ["Chaque chiffre a une source ou un test", "Pas de chiffre sans lien vers le document ou sans test automatique."],
        ["Les données restent maîtrisées", "Aucune donnée client ou non publique dans un outil non validé ; prestataires IA suivis comme des tiers TIC (DORA)."],
        ["Un registre des usages", "Chaque usage de l'IA est inscrit : finalité, données, responsable, contrôle. Les usages prévus ici sont internes ; leur classement au titre de l'AI Act est à confirmer par la conformité."],
        ["Mesurer avant, mesurer après", "Chaque chantier a un indicateur ; ce qui ne fait pas mieux que l'existant est arrêté."],
      ],
    },
    chantiersTitre: "Six chantiers",
    chantiersIntro: "Classés par ordre de lancement. L'axe « valeur » et l'axe « faisabilité » du graphique sont mes estimations, à revoir avec l'équipe.",
    etiquettes: { probleme: "Le problème", ia: "Ce que l'IA change", livrable: "Livrable", mesure: "Mesure du succès", gardefou: "Garde-fou", effort: "Effort", statut: "Statut" },
    statuts: { livre: "Démontré", propose: "Proposé", stage: "Pendant le stage" },
    efforts: { S: "quelques semaines", M: "1 à 2 mois", L: "plus de 2 mois" },
    chantiers: [
      { id: "tresorerie", nom: "Trésorerie bitcoin et règles 2027", statut: "livre", effort: "S", valeur: 5, faisabilite: 5,
        probleme: "À partir de 2027, chaque baisse du bitcoin peut réduire les fonds propres de la société de gestion, qui doivent rester au-dessus du minimum AMF. La question fiscale n'est pas tranchée.",
        ia: "J'ai lu les textes, codé et testé le moteur, publié le site, seul, avec l'IA. Il calcule le seuil de rupture, la probabilité de passer sous le minimum, les ventes forcées, les couvertures et la double peine.",
        livrable: "Le simulateur en ligne, son code testé et sa méthodologie. Suite : le calibrer sur les chiffres internes et y ajouter la stratégie de primes d'options effectivement suivie.",
        mesure: "Seuil de rupture et probabilité recalculés à chaque clôture, en moins d'une heure, à partir des chiffres réels.",
        gardefou: "Lecture fiscale et comptabilité de couverture validées par l'expert-comptable et un fiscaliste avant tout usage décisionnel." },
      { id: "btoc", nom: "Diagnostic BTOC pour les entreprises", statut: "stage", effort: "M", valeur: 5, faisabilite: 4,
        probleme: "Proposer le modèle BTOC à d'autres sociétés suppose, pour chaque prospect, une analyse comptable, fiscale et de liquidité sur mesure. Faite à la main, elle ne passe pas à l'échelle.",
        ia: "Le moteur devient un diagnostic : l'entreprise saisit ses chiffres, le moteur calcule, un agent rédige un rapport personnalisé (effet de l'ANC 2026-01, impôt selon la lecture retenue, liquidité, allocation tenable, rôle des options).",
        livrable: "Une version « entreprise commerciale » du simulateur (seuils de capitaux propres et de trésorerie au lieu du minimum AMF) et un modèle de rapport relu par Melanion avant envoi.",
        mesure: "Délai d'un diagnostic (de quelques jours à quelques heures), nombre de prospects qualifiés, taux de passage au rendez-vous.",
        gardefou: "Cadre réglementaire de l'offre (conseil ou information) à valider par la conformité ; aucun rapport envoyé sans relecture." },
      { id: "indice", nom: "Univers de l'indice et de l'ETF", statut: "stage", effort: "M", valeur: 4, faisabilite: 4,
        probleme: "L'indice retient chaque trimestre les actions dont la corrélation et la tendance suivent le bitcoin. De nouvelles sociétés à trésorerie bitcoin apparaissent sans cesse, et l'information est dispersée entre rapports, communiqués et dépôts réglementaires.",
        ia: "Un agent surveille les publications, repère les nouvelles sociétés exposées, extrait leurs avoirs en bitcoin avec la source, calcule corrélation et bêta, et prépare le dossier de la revue trimestrielle. Le comité décide.",
        livrable: "Un dossier de revue généré automatiquement, testé en double sur une revue réelle et comparé à la décision prise.",
        mesure: "Candidats repérés avant la revue, temps de préparation, aucune donnée sans source.",
        gardefou: "L'agent propose, il ne modifie jamais l'indice ; chaque chiffre extrait est lié à son document." },
      { id: "conformite", nom: "Veille réglementaire et conformité", statut: "stage", effort: "S", valeur: 4, faisabilite: 5,
        probleme: "Une société de gestion qui gère un ETF et détient du bitcoin suit l'AMF, l'ESMA, l'ANC, MiCA, l'AI Act et DORA, avec une petite équipe.",
        ia: "Une veille quotidienne sourcée et une fiche d'impact par texte (« ce qui change pour Melanion »), la préparation des contrôles et le registre des usages IA et des prestataires.",
        livrable: "Une veille en production dès le premier mois et un registre des usages IA tenu à jour.",
        mesure: "Délai entre la publication d'un texte et sa fiche d'impact ; contrôles documentés.",
        gardefou: "Le RCCI valide chaque fiche. Preuve que c'est nécessaire : dans ce projet, une première affirmation (« le gain latent passe en résultat ») était fausse ; c'est la lecture du texte officiel qui l'a corrigée." },
      { id: "investisseurs", nom: "Relations investisseurs et distribution", statut: "propose", effort: "M", valeur: 3, faisabilite: 4,
        probleme: "Questionnaires de due diligence, lettres aux investisseurs, réponses en français et en anglais : beaucoup de rédaction répétitive à partir des mêmes documents.",
        ia: "Une base de connaissances validée (documents réglementaires, politiques, historiques) et des brouillons sourcés ; l'agent de correspondance existant gagne des règles d'escalade claires.",
        livrable: "Une base de réponses validées et un circuit de relecture.",
        mesure: "Délai de réponse ; part des réponses reprises sans correction.",
        gardefou: "Communications commerciales relues selon les règles de l'AMF (claires, exactes et non trompeuses)." },
      { id: "recherche", nom: "Recherche pour les fonds d'options", statut: "propose", effort: "L", valeur: 4, faisabilite: 3,
        probleme: "Les stratégies systématiques sur options demandent des données propres, des tests reproductibles et une veille académique ; le temps des gérants est la contrainte.",
        ia: "Un copilote de recherche : banc de tests reproductible, relecture de code, veille des publications, rapports de risque rédigés à partir des chiffres.",
        livrable: "Un banc de tests documenté et une première idée testée de bout en bout avec un gérant.",
        mesure: "Délai entre une idée et son test ; tests reproductibles par un tiers.",
        gardefou: "Rien n'est exécuté sur le marché par l'IA ; données et code séparés des systèmes de production." },
    ],
    modele: {
      titre: "Remettre en cause le modèle",
      intro: "Le défi autorise à tout questionner. Trois pistes, avec leurs limites :",
      items: [
        ["De l'expertise au produit", "Les outils construits pour Melanion (diagnostic de trésorerie, moteur de risque) deviennent une porte d'entrée commerciale pour le BTOC, voire une offre en soi.", "Limite : un outil gratuit doit rester juste et à jour, sinon il nuit à la marque."],
        ["Des données à la licence", "L'univers des sociétés exposées au bitcoin, tenu pour l'indice, peut devenir une base de données ou une publication de référence.", "Limite : la valeur dépend de la qualité et de la fraîcheur ; il faut un processus fiable avant de vendre."],
        ["Une organisation pilotée par agents", "Chaque personne pilote plusieurs agents : les recrutements vont à la recherche et à la distribution plutôt qu'aux tâches de support.", "Limite : dépendance aux prestataires et risque opérationnel, à encadrer (DORA, plan de continuité)."],
      ],
    },
    stage: {
      titre: "Ce que je livrerais pendant le stage (8 mars – fin août 2027)",
      intro: "Un mois = un livrable vérifiable. Si le stage dure 4,5 mois, les mois 5 et 6 sont regroupés.",
      mois: [
        ["Mars", "Comprendre et poser les règles", "Entretiens avec chaque fonction, temps passé par tâche, charte et registre des usages IA, simulateur calibré sur les chiffres internes."],
        ["Avril", "Premiers gains rapides", "Veille réglementaire en production ; premier prototype du diagnostic BTOC sur des cas synthétiques."],
        ["Mai", "Diagnostic BTOC", "Version « entreprise commerciale » testée sur trois cas, puis sur un vrai prospect avec relecture."],
        ["Juin", "Indice en double", "Agent de l'univers de l'indice testé en parallèle de la revue trimestrielle, écarts analysés avec l'équipe."],
        ["Juillet", "Investisseurs et recherche", "Base de réponses validées ; banc de tests pour un gérant d'options."],
        ["Août", "Bilan et passation", "Mesures avant/après par chantier, documentation, décision de continuer ou d'arrêter chaque chantier."],
      ],
      besoins: {
        titre: "Ce qu'il me faudrait",
        items: ["Un référent par chantier (gérant, conformité, distribution).", "Un accès encadré aux données internes nécessaires, selon la charte.", "Des outils IA validés par la conformité."],
      },
    },
    preuve: {
      titre: "Ce qui est déjà montré",
      items: ["Le simulateur en ligne, en français et en anglais, avec son mode présentation.", "Le code public et plus de 100 tests automatiques du moteur, plus des tests de l'interface.", "La note de démarche : textes vérifiés, deux relectures externes, erreurs trouvées et corrigées."],
      liens: [["Simulateur", "#tableau"], ["Présentation", "#presentation"], ["Code et note de démarche", "https://github.com/IsmaelAq/tresorerie-bitcoin-2027"]],
    },
    graphe: { titre: "Valeur et faisabilité estimées", x: "Faisabilité", y: "Valeur", note: "Zone colorée : à lancer en premier. Cliquez sur un numéro pour aller au chantier." },
    sources: "Sources",
    avert: "Données publiques uniquement. Les estimations de valeur, de faisabilité et d'effort sont des propositions à discuter, pas des mesures.",
  },
  en: {
    titre: "AI roadmap for Melanion",
    sousTitre: "What is already done, what I would launch next, and what I would deliver during an internship from March to August 2027.",
    auteur: "Ismael Aqouar · CY Tech, Applied Mathematics and Finance · December 2026",
    imprimer: "PDF version",
    these: {
      titre: "The thesis in one sentence",
      texte: "Melanion has rare expertise (options, volatility, Bitcoin) and a small team. AI should not replace that expertise: it should remove what limits it, the time spent collecting, drafting, checking and answering, so a small team can do the work of a large one.",
    },
    constat: {
      titre: "Melanion today (public sources)",
      items: [
        ["AMF-authorised asset manager", "GP-13000020, founded in 2013 in Paris by Jad Comair."],
        ["Alternative funds", "Melanion Volatility and Melanion Alpha, award winners at the Hedge Fund Journal Performance Awards 2026."],
        ["Bitcoin equities ETF", "Europe's first UCITS ETF on Bitcoin-related equities (2021). About €7.7m of assets on 6 August 2026; index reviewed every quarter (review of 20 March 2026)."],
        ["Bitcoin treasury (BTOC)", "€50m announced in September 2025 for a Bitcoin treasury on the company's own balance sheet, without leverage, with the aim of then offering the model to other private companies."],
        ["Already using AI", "The challenge was sent to me by an AI correspondence agent that identifies itself as such and leaves decisions to humans."],
      ],
      contexte: {
        titre: "Why 2027 is a particular year",
        items: [
          "ANC Regulation 2026-01: for financial years starting in 2027, Bitcoin held is remeasured at each year-end; a fall creates a provision that reduces own funds.",
          "AMF (February 2026): 90% of respondents use AI or plan to within 12 months; 72% have an AI governance policy. Governance and risk control will be followed in supervision.",
          "AI Act: obligations for Annex III \"high-risk\" systems are postponed to 2 December 2027 (AI Omnibus regulation, adopted in 2026).",
        ],
      },
    },
    principes: {
      titre: "Five rules for every workstream",
      items: [
        ["A human signs everything that goes out", "Clients, regulator, market: AI prepares, a named person approves."],
        ["Every number has a source or a test", "No figure without a link to the document or an automated test."],
        ["Data stays under control", "No client or non-public data in an unapproved tool; AI providers managed as ICT third parties (DORA)."],
        ["A register of uses", "Each AI use is recorded: purpose, data, owner, control. The uses planned here are internal; their AI Act classification is to be confirmed by compliance."],
        ["Measure before, measure after", "Each workstream has an indicator; anything that does not beat the current way is stopped."],
      ],
    },
    chantiersTitre: "Six workstreams",
    chantiersIntro: "In launch order. The \"value\" and \"feasibility\" axes of the chart are my estimates, to be reviewed with the team.",
    etiquettes: { probleme: "The problem", ia: "What AI changes", livrable: "Deliverable", mesure: "Measure of success", gardefou: "Safeguard", effort: "Effort", statut: "Status" },
    statuts: { livre: "Shown", propose: "Proposed", stage: "During the internship" },
    efforts: { S: "a few weeks", M: "1 to 2 months", L: "over 2 months" },
    chantiers: [
      { id: "tresorerie", nom: "Bitcoin treasury and the 2027 rules", statut: "livre", effort: "S", valeur: 5, faisabilite: 5,
        probleme: "From 2027, every Bitcoin fall can reduce the asset manager's own funds, which must stay above the AMF minimum. The tax question is not settled.",
        ia: "I read the texts, coded and tested the engine and published the site, alone, with AI. It computes the breaking point, the probability of falling below the minimum, forced sales, hedges and the double hit.",
        livrable: "The online simulator, its tested code and its methodology. Next: calibrate it on internal figures and add the option-premium strategy actually used.",
        mesure: "Breaking point and probability recomputed at every year-end, in under an hour, from real figures.",
        gardefou: "Tax reading and hedge accounting approved by the auditor and a tax adviser before any decision use." },
      { id: "btoc", nom: "BTOC diagnostic for companies", statut: "stage", effort: "M", valeur: 5, faisabilite: 4,
        probleme: "Offering the BTOC model to other companies requires, for each prospect, a tailored accounting, tax and liquidity analysis. Done by hand, it does not scale.",
        ia: "The engine becomes a diagnostic: the company enters its figures, the engine computes, an agent drafts a tailored report (effect of ANC 2026-01, tax under the chosen reading, liquidity, sustainable allocation, role of options).",
        livrable: "A \"commercial company\" version of the simulator (equity and cash thresholds instead of the AMF minimum) and a report template reviewed by Melanion before sending.",
        mesure: "Time to produce a diagnostic (from days to hours), number of qualified prospects, rate of follow-up meetings.",
        gardefou: "Regulatory framing of the offer (advice or information) to be approved by compliance; no report sent without review." },
      { id: "indice", nom: "Index and ETF universe", statut: "stage", effort: "M", valeur: 4, faisabilite: 4,
        probleme: "Each quarter the index keeps the stocks whose correlation and trend follow Bitcoin. New Bitcoin-treasury companies keep appearing, and information is scattered across reports, press releases and filings.",
        ia: "An agent monitors publications, spots newly exposed companies, extracts their Bitcoin holdings with the source, computes correlation and beta, and prepares the quarterly review file. The committee decides.",
        livrable: "An automatically generated review file, run in parallel on a real review and compared with the decision taken.",
        mesure: "Candidates spotted before the review, preparation time, no data without a source.",
        gardefou: "The agent proposes, it never changes the index; every extracted figure links to its document." },
      { id: "conformite", nom: "Regulatory watch and compliance", statut: "stage", effort: "S", valeur: 4, faisabilite: 5,
        probleme: "An asset manager that runs an ETF and holds Bitcoin follows the AMF, ESMA, ANC, MiCA, the AI Act and DORA, with a small team.",
        ia: "A daily sourced watch and an impact note per text (\"what changes for Melanion\"), preparation of controls, and the register of AI uses and providers.",
        livrable: "A watch running from the first month and an up-to-date register of AI uses.",
        mesure: "Time between a text's publication and its impact note; documented controls.",
        gardefou: "The compliance officer approves each note. Proof it matters: in this project, an early claim (\"unrealised gains go through profit and loss\") was wrong; reading the official text corrected it." },
      { id: "investisseurs", nom: "Investor relations and distribution", statut: "propose", effort: "M", valeur: 3, faisabilite: 4,
        probleme: "Due diligence questionnaires, investor letters, answers in French and English: a lot of repetitive drafting from the same documents.",
        ia: "A validated knowledge base (regulatory documents, policies, track records) and sourced drafts; the existing correspondence agent gets clear escalation rules.",
        livrable: "A base of approved answers and a review circuit.",
        mesure: "Response time; share of answers reused without correction.",
        gardefou: "Marketing communications reviewed under AMF rules (clear, fair and not misleading)." },
      { id: "recherche", nom: "Research for the option funds", statut: "propose", effort: "L", valeur: 4, faisabilite: 3,
        probleme: "Systematic option strategies need clean data, reproducible tests and academic monitoring; the managers' time is the constraint.",
        ia: "A research copilot: a reproducible test bench, code review, monitoring of publications, risk reports drafted from the numbers.",
        livrable: "A documented test bench and a first idea tested end to end with a manager.",
        mesure: "Time from an idea to its test; tests reproducible by a third party.",
        gardefou: "AI executes nothing in the market; data and code kept apart from production systems." },
    ],
    modele: {
      titre: "Challenging the model",
      intro: "The challenge allows everything to be questioned. Three directions, with their limits:",
      items: [
        ["From expertise to product", "The tools built for Melanion (treasury diagnostic, risk engine) become a commercial entry point for BTOC, or even an offer in themselves.", "Limit: a free tool must stay accurate and up to date, or it hurts the brand."],
        ["From data to licensing", "The universe of Bitcoin-exposed companies, maintained for the index, can become a database or a reference publication.", "Limit: value depends on quality and freshness; a reliable process is needed before selling."],
        ["An organisation run with agents", "Each person runs several agents: hiring goes to research and distribution rather than support tasks.", "Limit: dependence on providers and operational risk, to be managed (DORA, continuity plan)."],
      ],
    },
    stage: {
      titre: "What I would deliver during the internship (8 March – end of August 2027)",
      intro: "One month = one verifiable deliverable. If the internship lasts 4.5 months, months 5 and 6 are combined.",
      mois: [
        ["March", "Understand and set the rules", "Interviews with each function, time spent per task, AI charter and register of uses, simulator calibrated on internal figures."],
        ["April", "First quick wins", "Regulatory watch in production; first prototype of the BTOC diagnostic on synthetic cases."],
        ["May", "BTOC diagnostic", "\"Commercial company\" version tested on three cases, then on a real prospect with review."],
        ["June", "Index in parallel", "Index-universe agent run alongside the quarterly review, gaps analysed with the team."],
        ["July", "Investors and research", "Base of approved answers; test bench for an option manager."],
        ["August", "Review and handover", "Before/after measures per workstream, documentation, decision to continue or stop each workstream."],
      ],
      besoins: {
        titre: "What I would need",
        items: ["One contact per workstream (manager, compliance, distribution).", "Controlled access to the internal data needed, under the charter.", "AI tools approved by compliance."],
      },
    },
    preuve: {
      titre: "What is already shown",
      items: ["The online simulator, in French and English, with its presentation mode.", "Public code and over 100 automated engine tests, plus interface tests.", "The approach note: texts checked, two external reviews, errors found and fixed."],
      liens: [["Simulator", "#tableau"], ["Presentation", "#presentation"], ["Code and approach note", "https://github.com/IsmaelAq/tresorerie-bitcoin-2027"]],
    },
    graphe: { titre: "Estimated value and feasibility", x: "Feasibility", y: "Value", note: "Shaded area: launch first. Click a number to jump to the workstream." },
    sources: "Sources",
    avert: "Public data only. Value, feasibility and effort estimates are proposals to discuss, not measurements.",
  },
};

const SOURCES_FEUILLE = [
  ["Melanion — About", "https://melanion.com/about/"],
  ["Melanion — Bitcoin Treasury", "https://treasury.melanion.com/"],
  ["PR Newswire — Melanion Capital Pioneers First Private Bitcoin Treasury Model in Europe (25/09/2025)", "https://www.prnewswire.com/news-releases/melanion-capital-pioneers-first-private-bitcoin-treasury-model-in-europe-302566212.html"],
  ["Melanion ETF — Quarterly rebalancing (2026)", "https://etf.melanion.com/en/news/etf-quarterly-rebalancing-strengthening-thematic-alignment/"],
  ["finanzen.at — Mélanion BTC Equities Universe UCITS ETF (volume au 06/08/2026)", "https://www.finanzen.at/etf/mélanion-btc-equities-universe-etf-fr0014002ih8/bmn"],
  ["The Hedge Fund Journal Performance Awards 2026 (AlphaMaven)", "https://alpha-maven.com/news/hedge-fund/the-hedge-fund-journal-performance-awards-2026"],
  ["AMF — Étude sur l'usage de l'IA par les acteurs des marchés financiers (02/02/2026)", "https://www.amf-france.org/fr/actualites-publications/communiques/communiques-de-lamf/lintelligence-artificielle-deja-largement-adoptee-par-les-acteurs-des-marches-financiers-selon-une"],
  ["Parlement européen — Digital Omnibus on AI", "https://www.europarl.europa.eu/legislative-train/package-digital-package/file-digital-omnibus-on-ai"],
  ["ANC — Règlement 2026-01", "https://www.anc.gouv.fr/files/anc/files/1_Normes_fran%C3%A7aises/Reglements/2026/2026%20homologu%C3%A9/REGLT_2026_01_JO-site.pdf"],
];

function rendreFeuille() {
  const v = $("vue-feuille");
  const F = FEUILLE[LANGUE] || FEUILLE.fr, E = F.etiquettes;
  const lien = (texte, href) => `<a href="${href}"${href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${echapper(texte)}</a>`;
  v.innerHTML = `<article class="feuille">
    <header class="feuille-tete"><div><h1>${F.titre}</h1><p class="intro">${F.sousTitre}</p><p class="auteur">${F.auteur}</p></div>
      <button type="button" class="btn secondaire petit" id="feuille-pdf">${F.imprimer}</button></header>
    <section class="these"><h2>${F.these.titre}</h2><p>${F.these.texte}</p></section>
    <section class="feuille-bloc"><h2>${F.constat.titre}</h2>
      <dl class="faits">${F.constat.items.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>
      <h3>${F.constat.contexte.titre}</h3><ul>${F.constat.contexte.items.map((x) => `<li>${x}</li>`).join("")}</ul></section>
    <section class="feuille-bloc"><h2>${F.principes.titre}</h2>
      <ol class="regles">${F.principes.items.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join("")}</ol></section>
    <section class="feuille-bloc"><h2>${F.chantiersTitre}</h2><p class="aide">${F.chantiersIntro}</p>
      <div class="carte graphe"><div class="graphe-entete"><h3>${F.graphe.titre}</h3>
        <span class="legende-statuts">${["livre", "stage", "propose"].map((k) => `<span><i class="puce-${k}"></i>${F.statuts[k]}</span>`).join("")}</span></div><div id="g-feuille"></div>
        <p class="aide" style="margin:6px 0 0">${F.graphe.note}</p></div>
      <div class="chantiers">${F.chantiers.map((c, i) => `<article class="chantier statut-${c.statut}" id="ch-${c.id}">
        <header><span class="num">${i + 1}</span><h3>${c.nom}</h3><span class="badge-statut">${F.statuts[c.statut]}</span></header>
        <dl>
          <dt>${E.probleme}</dt><dd>${c.probleme}</dd>
          <dt>${E.ia}</dt><dd>${c.ia}</dd>
          <dt>${E.livrable}</dt><dd>${c.livrable}</dd>
          <dt>${E.mesure}</dt><dd>${c.mesure}</dd>
          <dt>${E.gardefou}</dt><dd>${c.gardefou}</dd>
        </dl>
        <footer>${E.effort} : ${F.efforts[c.effort]}${c.id === "tresorerie" ? ` · ${lien(LANGUE === "en" ? "Open the simulator →" : "Ouvrir le simulateur →", "#tableau")}` : ""}</footer>
      </article>`).join("")}</div></section>
    <section class="feuille-bloc"><h2>${F.modele.titre}</h2><p>${F.modele.intro}</p>
      <div class="pistes-modele">${F.modele.items.map(([a, b, c]) => `<div class="carte"><h3>${a}</h3><p>${b}</p><p class="limite">${c}</p></div>`).join("")}</div></section>
    <section class="feuille-bloc"><h2>${F.stage.titre}</h2><p class="aide">${F.stage.intro}</p>
      <ol class="frise">${F.stage.mois.map(([m, t, d]) => `<li><span class="mois">${m}</span><b>${t}</b><span>${d}</span></li>`).join("")}</ol>
      <h3>${F.stage.besoins.titre}</h3><ul>${F.stage.besoins.items.map((x) => `<li>${x}</li>`).join("")}</ul></section>
    <section class="feuille-bloc preuve"><h2>${F.preuve.titre}</h2><ul>${F.preuve.items.map((x) => `<li>${x}</li>`).join("")}</ul>
      <p class="liens-preuve">${F.preuve.liens.map(([a, b]) => lien(a, b)).join(" · ")}</p></section>
    <section class="feuille-bloc sources"><h2>${F.sources}</h2><ol>${SOURCES_FEUILLE.map(([a, b]) => `<li>${lien(a, b)}</li>`).join("")}</ol>
      <p class="aide">${F.avert}</p></section>
  </article>`;
  $("feuille-pdf").addEventListener("click", () => {
    document.body.classList.add("impression-feuille");
    window.print();
    setTimeout(() => document.body.classList.remove("impression-feuille"), 500);
  });
  grapheFeuille($("g-feuille"), F);
}

/* Matrice valeur × faisabilité : bulles cliquables qui mènent au chantier. */
function grapheFeuille(conteneur, F) {
  if (!window.echarts) { conteneur.closest(".carte").hidden = true; return; }
  const couleur = { livre: COULEURS.turquoise, stage: COULEURS.nuit, propose: COULEURS.orange };
  const g = ecInit(conteneur, 340);
  // Petits décalages pour séparer les chantiers qui ont la même estimation.
  const vus = {};
  const points = F.chantiers.map((c, i) => {
    const cle = c.valeur + "-" + c.faisabilite;
    const k = (vus[cle] = (vus[cle] || 0) + 1) - 1;
    return { name: `${i + 1}. ${c.nom}`, value: [c.faisabilite + (k ? 0.18 * k : 0), c.valeur - (k ? 0.12 * k : 0)], id: c.id,
      itemStyle: { color: couleur[c.statut] }, statut: F.statuts[c.statut] };
  });
  g.setOption({
    animationDuration: 500,
    grid: { left: 8, right: 24, top: 16, bottom: 36, containLabel: true },
    xAxis: { type: "value", min: 2.5, max: 5.6, name: F.graphe.x, nameLocation: "middle", nameGap: 26, ...AXE, axisLabel: { show: false },
      nameTextStyle: { color: COULEURS.gris, fontFamily: POLICE } },
    yAxis: { type: "value", min: 2.5, max: 5.6, name: F.graphe.y, nameLocation: "middle", nameGap: 12, ...AXE, axisLabel: { show: false },
      nameTextStyle: { color: COULEURS.gris, fontFamily: POLICE } },
    tooltip: { ...BULLE, formatter: (p) => `<b>${p.name}</b><br>${p.data.statut}` },
    series: [{ type: "scatter", symbolSize: 22, data: points,
      label: { show: true, formatter: (p) => p.name.split(".")[0], color: "#fff", fontFamily: MONO, fontWeight: 600 },
      markArea: { silent: true, itemStyle: { color: "rgba(15,139,141,.06)" }, data: [[{ xAxis: 4, yAxis: 4 }, { xAxis: 5.6, yAxis: 5.6 }]] } }],
  }, true);
  g.off("click");
  g.on("click", (p) => { const e = document.getElementById("ch-" + p.data.id); if (e) e.scrollIntoView({ behavior: "smooth", block: "start" }); });
  conteneur.setAttribute("role", "img");
  conteneur.setAttribute("aria-label", F.graphe.titre);
}
