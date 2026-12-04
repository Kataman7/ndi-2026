"""bodyHealth reference data, ported from BodyGuard and translated.

- INCIDENTS: what each medical incident is, where it shows on the body map,
  and conservative first-aid guidance (steps, « never do », when to escalate).
- SCENARIOS: deterministic demo situations for the jury (vital signs + incidents).

Pure data: no logic here, see app/bodyhealth_care.py.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

IncidentType = Literal[
    "heat_exhaustion",
    "heatstroke",
    "dehydration",
    "cardiovascular_emergency",
    "respiratory_distress",
    "anaphylaxis",
    "seizure",
    "fall_fracture",
    "snakebite",
    "severe_bleeding",
    "telemetry_unavailable",
]
Severity = Literal["warning", "critical"]
Zone = Literal["tete", "coeur", "poumons", "corps", "bras_g", "bras_d", "jambe_g", "jambe_d"]

DISCLAIMER = "Conduite à tenir d'urgence, pas un diagnostic médical."


@dataclass(frozen=True)
class IncidentDef:
    title: str
    description: str
    zones: tuple[Zone, ...]
    summary: str
    steps: tuple[str, ...]
    do_not: tuple[str, ...]
    escalate_if: str


INCIDENTS: dict[IncidentType, IncidentDef] = {
    "heat_exhaustion": IncidentDef(
        "Épuisement par la chaleur possible",
        "Température corporelle et pouls élevés sous forte chaleur.",
        ("corps",),
        "Arrêter l'effort, refroidir le corps, boire seulement si parfaitement lucide.",
        (
            "Arrêter immédiatement toute activité physique et se reposer.",
            "Se mettre à l'ombre et desserrer l'équipement lourd.",
            "Refroidir la peau (linge mouillé, brumisation, éventail) : cou, aisselles, aine.",
            "Boire de petites gorgées d'eau ou de solution électrolytique, seulement si lucide et sans nausée.",
        ),
        (
            "Ne pas reprendre la marche avant la disparition complète des symptômes.",
            "Ne pas forcer à boire en cas de vomissements, de somnolence ou de confusion.",
        ),
        "vomissements, malaise, confusion ou aggravation des symptômes.",
    ),
    "heatstroke": IncidentDef(
        "Coup de chaleur",
        "Hyperthermie critique : urgence vitale.",
        ("corps", "tete"),
        "Urgence vitale : prévenir le QG immédiatement et refroidir rapidement.",
        (
            "Déclencher l'assistance d'urgence tout de suite, sans attendre une amélioration.",
            "Mettre à l'ombre et retirer vêtements et équipement.",
            "Refroidir vite : arroser d'eau froide, linges mouillés au cou, aux aisselles et à l'aine, ventiler.",
            "Si inconscient mais respire normalement : position latérale de sécurité, surveiller la respiration.",
        ),
        (
            "JAMAIS d'eau, de nourriture ou de médicament par la bouche si confus, somnolent ou inconscient.",
            "Ne pas retarder le refroidissement ni l'alerte.",
        ),
        "confusion, effondrement, convulsions ou baisse de conscience : évacuation immédiate.",
    ),
    "dehydration": IncidentDef(
        "Déshydratation",
        "Réserves en eau du corps trop basses.",
        ("corps",),
        "Faire une pause à l'ombre et boire par petites gorgées si lucide.",
        (
            "Arrêter l'effort, s'asseoir ou s'allonger à l'ombre.",
            "Desserrer les vêtements et se protéger du soleil et du vent.",
            "Boire régulièrement de petites gorgées d'eau ou de solution de réhydratation.",
        ),
        (
            "Ne pas boire de grandes quantités d'un coup en cas de nausée.",
            "Jamais de liquide par la bouche si confus, en malaise ou incapable d'avaler.",
        ),
        "confusion, malaise, vomissements persistants ou impossibilité de garder l'eau.",
    ),
    "cardiovascular_emergency": IncidentDef(
        "Urgence cardiovasculaire possible",
        "Douleur thoracique et rythme cardiaque très inhabituel.",
        ("coeur",),
        "Alerter immédiatement, rester totalement immobile, suivre les consignes du QG.",
        (
            "Déclencher l'assistance d'urgence (SOS) et garder le contact radio si possible.",
            "Rester au repos complet, assis ou semi-allongé.",
            "Desserrer col, sangles du sac et vêtements serrés.",
            "Si inconscient et ne respire pas normalement : RCP / défibrillateur si formé et disponible.",
        ),
        (
            "Ne pas marcher ni poursuivre l'effort.",
            "Ne pas se fier au pouls du bracelet pour confirmer ou exclure un infarctus.",
        ),
        "douleur thoracique, essoufflement sévère ou effondrement.",
    ),
    "respiratory_distress": IncidentDef(
        "Détresse respiratoire",
        "Oxygénation du sang basse et respiration difficile.",
        ("poumons",),
        "Position assise penchée en avant, alerter si sévère.",
        (
            "Alerter immédiatement si la gêne est sévère ou la SpO2 critique.",
            "S'asseoir droit, légèrement penché en avant, pour faciliter la respiration.",
            "Desserrer sangles, col et harnais.",
            "Si lucide et équipé d'un inhalateur prescrit, l'utiliser.",
        ),
        (
            "Ne pas forcer à s'allonger à plat sur le dos.",
            "Ne pas rester seul sans surveillance.",
        ),
        "essoufflement sévère, impossibilité de finir une phrase, lèvres bleutées.",
    ),
    "anaphylaxis": IncidentDef(
        "Réaction allergique grave (anaphylaxie)",
        "Gonflement du visage ou de la langue, urticaire, respiration difficile.",
        ("tete", "poumons"),
        "Alerter immédiatement et utiliser un auto-injecteur d'adrénaline prescrit si disponible.",
        (
            "Déclencher l'assistance d'urgence : le gonflement des voies aériennes peut s'aggraver vite.",
            "Auto-injecteur d'adrénaline prescrit : injection immédiate dans la face externe de la cuisse.",
            "Allongé jambes surélevées si étourdi, ou assis si la respiration est le problème principal.",
            "Noter l'heure de l'injection : une seconde dose peut être nécessaire après 5 à 15 minutes.",
        ),
        (
            "Ne pas se lever ni marcher brusquement.",
            "Ne rien boire si la déglutition ou la respiration est gênée.",
        ),
        "gonflement du visage, voix rauque, sifflement, vertiges ou urticaire étendue.",
    ),
    "seizure": IncidentDef(
        "Crise convulsive",
        "Mouvements rythmiques anormaux et perte de réaction.",
        ("tete",),
        "Protéger des dangers, amortir la tête, chronométrer, ne jamais maintenir.",
        (
            "Écarter les objets durs ou tranchants et protéger la tête avec un vêtement.",
            "Chronométrer la crise dès le début.",
            "Quand les mouvements s'arrêtent : position latérale de sécurité.",
            "Alerter et rester à côté jusqu'au réveil complet.",
        ),
        (
            "JAMAIS maintenir ou bloquer les membres.",
            "JAMAIS rien mettre dans la bouche.",
            "Ni eau, ni nourriture, ni médicament avant le réveil complet.",
        ),
        "crise de plus de 5 minutes, crises répétées, blessure ou absence de réveil.",
    ),
    "fall_fracture": IncidentDef(
        "Chute / fracture possible",
        "Choc brutal puis immobilité, douleur à la jambe droite.",
        ("jambe_d",),
        "Vérifier la conscience, éviter de bouger, immobiliser si possible.",
        (
            "Vérifier conscience, respiration et sécurité du lieu avant de bouger.",
            "Ne pas bouger cou, dos, hanche ou membre blessé sans nécessité.",
            "Comprimer autour (pas sur) une déformation en cas de saignement.",
            "Immobiliser le membre dans la position trouvée et garder au chaud.",
        ),
        (
            "Ne pas essayer de remettre un os en place.",
            "Ne pas forcer l'appui sur une jambe, une cheville ou une hanche blessée.",
        ),
        "inconscience, saignement important, engourdissement, membre pâle ou froid.",
    ),
    "snakebite": IncidentDef(
        "Morsure de serpent",
        "Morsure signalée à la jambe gauche, gonflement et douleur.",
        ("jambe_g",),
        "Rester immobile, immobiliser le membre, retirer ce qui serre, évacuer.",
        (
            "Rester totalement immobile et calme : bouger accélère la diffusion du venin.",
            "Immobiliser le membre (attelle lâche) au niveau du cœur ou un peu plus bas.",
            "Retirer bagues, montre, bracelet et chaussures serrées avant le gonflement.",
            "Déclencher l'évacuation et noter l'heure exacte de la morsure.",
        ),
        (
            "JAMAIS inciser la morsure.",
            "JAMAIS aspirer le venin, à la bouche ou avec un appareil.",
            "JAMAIS de garrot, de bande serrée, de glace ou de choc électrique.",
        ),
        "gonflement rapide, vertiges, nausées, paupières tombantes ou gêne respiratoire.",
    ),
    "severe_bleeding": IncidentDef(
        "Hémorragie",
        "Saignement important à l'avant-bras gauche, signes de choc.",
        ("bras_g",),
        "Alerter et comprimer fermement et en continu la plaie.",
        (
            "Déclencher l'assistance d'urgence.",
            "Comprimer fermement et en continu la plaie avec un tissu propre ou une compresse.",
            "Si le sang traverse, rajouter des compresses par-dessus sans retirer la première.",
            "Allonger, garder au chaud et immobile ; surveiller conscience et respiration.",
            "Garrot uniquement si formé ET si la compression ne suffit pas sur un membre.",
        ),
        (
            "Ne pas retirer une compresse imbibée.",
            "Ne pas retarder la compression.",
        ),
        "saignement artériel incontrôlé, pâleur, vertiges, pouls rapide ou malaise.",
    ),
    "telemetry_unavailable": IncidentDef(
        "Capteur santé muet",
        "Le bracelet ne transmet plus tout ou partie des mesures.",
        (),
        "Données manquantes : vérifier l'état de l'explorateur manuellement.",
        (
            "Vérifier la batterie, le contact du bracelet et la liaison.",
            "Faire un point manuel : l'explorateur répond-il, a-t-il des symptômes ?",
            "Ne pas supposer que tout va bien parce qu'aucune alerte ne s'affiche.",
        ),
        ("Ne jamais considérer des données manquantes comme normales.",),
        "l'explorateur ne confirme pas son état ou le signal reste perdu en zone dangereuse.",
    ),
}


@dataclass(frozen=True)
class Scenario:
    name: str
    description: str
    risk: Literal["normal", "warning", "critical"]  # what the demo is expected to show
    heart_rate_bpm: int
    body_temp_c: float
    spo2_pct: int
    hydration_pct: float
    activity: str = "repos"
    incidents: tuple[tuple[IncidentType, Severity], ...] = field(default=())


SCENARIOS: dict[str, Scenario] = {
    "normal_expedition": Scenario(
        "Marche normale", "Marche régulière, constantes normales, aucun symptôme.", "normal", 74, 36.8, 98, 85, "marche"
    ),
    "heat_exhaustion": Scenario(
        "Épuisement par la chaleur",
        "Pouls à 118, 38,3 °C, faiblesse et vertiges sous 44 °C.",
        "warning",
        118,
        38.3,
        97,
        62,
        incidents=(("heat_exhaustion", "warning"),),
    ),
    "heatstroke": Scenario(
        "Coup de chaleur",
        "Hyperthermie à 40,4 °C, pouls à 142, confusion et effondrement.",
        "critical",
        142,
        40.4,
        95,
        50,
        incidents=(("heatstroke", "critical"),),
    ),
    "severe_dehydration": Scenario(
        "Déshydratation sévère",
        "Pouls à 112, soif intense, vertiges, hydratation à 52 %.",
        "warning",
        112,
        37.5,
        97,
        52,
        incidents=(("dehydration", "warning"),),
    ),
    "cardiovascular_emergency": Scenario(
        "Urgence cardiovasculaire",
        "Douleur thoracique, essoufflement sévère, pouls à 148.",
        "critical",
        148,
        36.7,
        91,
        80,
        incidents=(("cardiovascular_emergency", "critical"),),
    ),
    "respiratory_distress": Scenario(
        "Détresse respiratoire",
        "SpO2 à 85 %, respiration rapide et difficile.",
        "critical",
        126,
        37.1,
        85,
        80,
        incidents=(("respiratory_distress", "critical"),),
    ),
    "anaphylaxis": Scenario(
        "Anaphylaxie",
        "Gonflement du visage et de la langue, urticaire, SpO2 à 89 %.",
        "critical",
        132,
        36.9,
        89,
        80,
        incidents=(("anaphylaxis", "critical"),),
    ),
    "seizure": Scenario(
        "Crise convulsive",
        "Mouvements rythmiques anormaux et perte de réaction.",
        "critical",
        135,
        37.3,
        93,
        80,
        incidents=(("seizure", "critical"),),
    ),
    "fall_fracture": Scenario(
        "Chute / fracture",
        "Choc brutal, immobilité, douleur à la jambe droite.",
        "warning",
        108,
        36.7,
        97,
        78,
        incidents=(("fall_fracture", "warning"),),
    ),
    "snakebite": Scenario(
        "Morsure de serpent",
        "Morsure à la jambe gauche près du camp, gonflement et douleur.",
        "critical",
        116,
        36.9,
        96,
        75,
        incidents=(("snakebite", "critical"),),
    ),
    "severe_bleeding": Scenario(
        "Hémorragie",
        "Plaie à l'avant-bras gauche, pouls à 134, début de choc.",
        "critical",
        134,
        36.1,
        92,
        70,
        incidents=(("severe_bleeding", "critical"),),
    ),
}
