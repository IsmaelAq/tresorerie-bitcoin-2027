"""Tenue des comptes d'un portefeuille de bitcoin selon le PCG modifié par le règlement ANC 2026-01.

Règles appliquées (texte officiel, JO du 3/09/2026) :

* art. 619-10 : entrée au compte 522 « crypto-actifs et assimilés détenus » ;
  les frais accessoires d'acquisition sont des **charges**, pas du coût.
* art. 619-12 : évaluation à la valeur vénale à chaque clôture ; l'écart est
  inscrit dans des comptes transitoires du bilan, 4742 (actif, perte latente)
  ou 4752 (passif, gain latent), en contrepartie du 522 ; une perte latente
  entraîne une provision pour risque.
* art. 619-15 : plus ou moins-value de cession calculée en PEPS (FIFO) ou au coût
  moyen pondéré (CUMP) ; comptes 7674 (profit) et 6674 (perte).

Choix de ce module, non fixés par le texte :

* l'écart de la clôture précédente est extourné avant le nouvel écart, comme pour
  les écarts de conversion, ce qui ramène le 522 au coût pendant l'exercice ;
* comptes de provision : 1518 « Autres provisions pour risques », dotation 6865,
  reprise 7865 ; frais : 627 « Services bancaires et assimilés ».
* ``frais_incorpores=True`` reproduit la lecture de certains articles
  (frais dans le coût) : utile pour comparer, contraire à l'art. 619-10.
"""

from dataclasses import dataclass, field


@dataclass
class Ecriture:
    date: str
    compte: str
    libelle: str
    debit: float = 0.0
    credit: float = 0.0


@dataclass
class Lot:
    quantite: float
    prix_unitaire: float


@dataclass
class Registre:
    methode: str = "CUMP"
    frais_incorpores: bool = False
    lots: list = field(default_factory=list)
    ecart: float = 0.0          # >0 : solde du 4752 ; <0 : solde du 4742
    provision: float = 0.0      # solde du 1518
    journal: list = field(default_factory=list)

    def __post_init__(self):
        if self.methode not in ("CUMP", "FIFO"):
            raise ValueError("méthode : 'CUMP' ou 'FIFO'")

    # -- état -------------------------------------------------------------
    @property
    def quantite(self) -> float:
        return sum(l.quantite for l in self.lots)

    @property
    def cout(self) -> float:
        return sum(l.quantite * l.prix_unitaire for l in self.lots)

    @property
    def cout_unitaire_moyen(self) -> float:
        q = self.quantite
        return self.cout / q if q else 0.0

    def _ecrire(self, date, compte, libelle, debit=0.0, credit=0.0):
        self.journal.append(Ecriture(date, compte, libelle, round(debit, 2), round(credit, 2)))

    # -- opérations --------------------------------------------------------
    def acheter(self, date: str, quantite: float, prix_unitaire: float, frais: float = 0.0):
        if quantite <= 0 or prix_unitaire <= 0 or frais < 0:
            raise ValueError("achat invalide")
        montant = quantite * prix_unitaire
        if self.frais_incorpores:
            prix_unitaire = (montant + frais) / quantite
            montant += frais
        self._ecrire(date, "522", "Achat de bitcoin", debit=montant)
        if frais and not self.frais_incorpores:
            self._ecrire(date, "627", "Frais d'acquisition (art. 619-10)", debit=frais)
        self._ecrire(date, "512", "Banque", credit=montant + (0 if self.frais_incorpores else frais))
        self.lots.append(Lot(quantite, prix_unitaire))
        if self.methode == "CUMP":
            self.lots = [Lot(self.quantite, self.cout_unitaire_moyen)]

    def cout_de_sortie(self, quantite: float) -> float:
        """Coût des unités cédées (art. 619-15), sans modifier le registre."""
        if quantite > self.quantite + 1e-12:
            raise ValueError("quantité cédée supérieure à la quantité détenue")
        reste, cout = quantite, 0.0
        for lot in self.lots:
            pris = min(reste, lot.quantite)
            cout += pris * lot.prix_unitaire
            reste -= pris
            if reste <= 1e-15:
                break
        return cout

    def vendre(self, date: str, quantite: float, prix_unitaire: float, frais: float = 0.0) -> float:
        """Cède des bitcoins ; renvoie la plus ou moins-value (hors frais)."""
        cout = self.cout_de_sortie(quantite)
        produit = quantite * prix_unitaire
        resultat = produit - cout
        self._ecrire(date, "512", "Produit de cession", debit=produit - frais)
        if frais:
            self._ecrire(date, "627", "Frais de cession", debit=frais)
        self._ecrire(date, "522", "Sortie au coût", credit=cout)
        if resultat >= 0:
            self._ecrire(date, "7674", "Produit net sur cession de crypto-actifs", credit=resultat)
        else:
            self._ecrire(date, "6674", "Charge nette sur cession de crypto-actifs", debit=-resultat)
        reste = quantite
        nouveaux = []
        for lot in self.lots:
            pris = min(reste, lot.quantite)
            reste -= pris
            if lot.quantite - pris > 1e-15:
                nouveaux.append(Lot(lot.quantite - pris, lot.prix_unitaire))
        self.lots = nouveaux
        return resultat

    def cloturer(self, date: str, cours: float) -> dict:
        """Évaluation à la clôture (art. 619-12). Renvoie l'effet sur le résultat."""
        # extourne de l'écart précédent
        if self.ecart > 0:
            self._ecrire(date, "4752", "Extourne du gain latent précédent", debit=self.ecart)
            self._ecrire(date, "522", "Extourne du gain latent précédent", credit=self.ecart)
        elif self.ecart < 0:
            self._ecrire(date, "522", "Extourne de la perte latente précédente", debit=-self.ecart)
            self._ecrire(date, "4742", "Extourne de la perte latente précédente", credit=-self.ecart)
        valeur_venale = self.quantite * cours
        ecart = valeur_venale - self.cout
        if ecart > 0:
            self._ecrire(date, "522", "Gain latent (art. 619-12)", debit=ecart)
            self._ecrire(date, "4752", "Différence d'évaluation, passif", credit=ecart)
        elif ecart < 0:
            self._ecrire(date, "4742", "Différence d'évaluation, actif", debit=-ecart)
            self._ecrire(date, "522", "Perte latente (art. 619-12)", credit=-ecart)
        provision = max(0.0, -ecart)
        variation = provision - self.provision
        if variation > 0:
            self._ecrire(date, "6865", "Dotation à la provision pour risque", debit=variation)
            self._ecrire(date, "1518", "Provision pour risque, perte latente", credit=variation)
        elif variation < 0:
            self._ecrire(date, "1518", "Reprise de provision", debit=-variation)
            self._ecrire(date, "7865", "Reprise de provision pour risque", credit=-variation)
        self.ecart, self.provision = ecart, provision
        return {
            "valeur_venale": valeur_venale,
            "cout": self.cout,
            "ecart": ecart,
            "compte_4752": max(ecart, 0.0),
            "compte_4742": max(-ecart, 0.0),
            "provision": provision,
            "effet_resultat": -variation,
        }

    def charges_et_produits(self) -> float:
        """Solde des comptes de classe 6 et 7 du journal (effet sur le résultat)."""
        solde = 0.0
        for e in self.journal:
            if e.compte[0] in "67":
                solde += e.credit - e.debit
        return solde

    def balance(self) -> dict:
        soldes = {}
        for e in self.journal:
            soldes[e.compte] = soldes.get(e.compte, 0.0) + e.debit - e.credit
        return {k: round(v, 2) for k, v in sorted(soldes.items()) if abs(v) > 0.005}
