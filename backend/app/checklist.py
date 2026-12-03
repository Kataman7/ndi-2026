"""Check-list, planification, suivi.

- Mission protocols: recurring tasks (health check, solar panels, water...)
  the explorer must do and tick, so the HQ can verify the mission plan.
- Leaving camp: is everything packed, charged and sufficient for the length
  and mode (on foot / with QrX16) of the outing?
Owner: the « checklist » workstream (front: frontend/src/pages/Checklist.tsx).
"""

from __future__ import annotations

import threading
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.deps import Log, Now
from app.simulator import NAMIBIA

Category = Literal["sante", "materiel", "survie", "camp"]
Frequency = Literal["daily", "weekly", "once"]


class Task(BaseModel):
    id: str
    title: str
    category: Category
    frequency: Frequency
    last_done_at: datetime | None = None


class TaskView(Task):
    due: bool


class Equipment(BaseModel):
    id: str
    name: str
    category: Literal["communication", "securite", "eau", "vivres", "technique"]
    weight_kg: float
    battery_pct: int | None = None  # None = not electrical


class BatteryUpdate(BaseModel):
    battery_pct: int = Field(ge=0, le=100)


class TaskDone(BaseModel):
    task_id: str = Field(min_length=1, max_length=40)


class SortieIn(BaseModel):
    duration_h: float = Field(gt=0, le=96)
    mode: Literal["pied", "robot"] = "pied"
    packed: list[str] = Field(default_factory=list)
    water_l: float = Field(default=0, ge=0, le=200)


class LowBattery(BaseModel):
    id: str
    name: str
    battery_pct: int
    required_pct: int


class SortieCheck(BaseModel):
    ready: bool
    missing: list[str]
    low_battery: list[LowBattery]
    water_needed_l: float
    water_packed_l: float
    total_weight_kg: float
    max_weight_kg: float
    warnings: list[str]


DEFAULT_TASKS = [
    Task(id="bilan-sante", title="Bilan de santé (pouls, température, poids)", category="sante", frequency="daily"),
    Task(id="eau", title="Vérifier les réserves d'eau", category="survie", frequency="daily"),
    Task(id="panneaux", title="Dépoussiérer les panneaux solaires", category="materiel", frequency="daily"),
    Task(id="perimetre", title="Inspection du périmètre avec CH2019", category="camp", frequency="daily"),
    Task(id="eolienne", title="Contrôle de l'éolienne", category="materiel", frequency="weekly"),
    Task(id="balise", title="Test de la balise de détresse", category="survie", frequency="weekly"),
]

DEFAULT_EQUIPMENT = [
    Equipment(id="radio", name="Radio satellite", category="communication", weight_kg=0.9, battery_pct=95),
    Equipment(id="gps", name="GPS", category="communication", weight_kg=0.3, battery_pct=80),
    Equipment(id="balise", name="Balise de détresse", category="securite", weight_kg=0.4, battery_pct=100),
    Equipment(id="trousse", name="Trousse de secours", category="securite", weight_kg=1.2),
    Equipment(id="frontale", name="Lampe frontale", category="technique", weight_kg=0.2, battery_pct=35),
    Equipment(id="solaire", name="Panneau solaire pliable", category="technique", weight_kg=1.5),
    Equipment(id="rations", name="Rations (1 jour)", category="vivres", weight_kg=1.0),
    Equipment(id="telephone", name="Téléphone", category="communication", weight_kg=0.2, battery_pct=60),
]

ALWAYS_REQUIRED = ("radio", "gps", "balise", "trousse")
WATER_L_PER_HOUR = 0.75  # in 45 °C heat, drinking ~0.75 L per hour out
MAX_WEIGHT_KG = {"pied": 25.0, "robot": 150.0}


def required_battery(duration_h: float) -> int:
    """Battery needed to last the outing, with a 20 % safety margin."""
    return min(100, round(20 + 4 * duration_h))


def required_items(duration_h: float) -> list[str]:
    items = list(ALWAYS_REQUIRED)
    if duration_h > 10:
        items.append("frontale")  # will be out after dark
    if duration_h > 24:
        items += ["solaire", "rations"]
    return items


def check_sortie(data: SortieIn, equipment: dict[str, Equipment]) -> SortieCheck:
    packed = [equipment[i] for i in data.packed if i in equipment]
    packed_ids = {e.id for e in packed}
    need = required_battery(data.duration_h)
    missing = [equipment[i].name for i in required_items(data.duration_h) if i not in packed_ids]
    low = [
        LowBattery(id=e.id, name=e.name, battery_pct=e.battery_pct, required_pct=need)
        for e in packed
        if e.battery_pct is not None and e.battery_pct < need
    ]
    water_needed = round(data.duration_h * WATER_L_PER_HOUR, 1)
    weight = round(sum(e.weight_kg for e in packed) + data.water_l, 1)  # 1 L of water = 1 kg
    max_weight = MAX_WEIGHT_KG[data.mode]
    warnings = [f"Matériel manquant : {name}" for name in missing]
    warnings += [f"{b.name} chargé à {b.battery_pct} % (besoin {b.required_pct} %)" for b in low]
    if data.water_l < water_needed:
        warnings.append(f"Eau insuffisante : {data.water_l} L emportés pour {water_needed} L nécessaires")
    if weight > max_weight:
        warnings.append(f"Charge de {weight} kg au-delà de {max_weight} kg à {data.mode}")
    unknown = sorted(set(data.packed) - set(equipment))
    warnings += [f"Équipement inconnu : {i}" for i in unknown]
    return SortieCheck(
        ready=not warnings,
        missing=missing,
        low_battery=low,
        water_needed_l=water_needed,
        water_packed_l=data.water_l,
        total_weight_kg=weight,
        max_weight_kg=max_weight,
        warnings=warnings,
    )


def is_due(task: Task, now: datetime) -> bool:
    if task.last_done_at is None:
        return True
    if task.frequency == "once":
        return False
    done_day = task.last_done_at.astimezone(NAMIBIA).date()
    today = now.astimezone(NAMIBIA).date()
    if task.frequency == "daily":
        return done_day < today
    return today - done_day >= timedelta(days=7)


class ChecklistStore:
    def __init__(self) -> None:
        self.tasks = {t.id: t.model_copy() for t in DEFAULT_TASKS}
        self.equipment = {e.id: e.model_copy() for e in DEFAULT_EQUIPMENT}
        self.lock = threading.Lock()


router = APIRouter(prefix="/api", tags=["checklist"])


def get_store(request: Request) -> ChecklistStore:
    return request.app.state.checklist


Store = Annotated[ChecklistStore, Depends(get_store)]


@router.get("/tasks")
def list_tasks(store: Store, now: Now) -> list[TaskView]:
    at = now()
    return [TaskView(**t.model_dump(), due=is_due(t, at)) for t in store.tasks.values()]


@router.post("/tasks/done")
def complete_task(data: TaskDone, store: Store, now: Now, log: Log) -> TaskView:
    task_id = data.task_id
    with store.lock:
        task = store.tasks.get(task_id)
        if task is None:
            raise HTTPException(404, "task not found")
        task.last_done_at = now()
    log.info("task done", component="checklist", task=task_id)
    return TaskView(**task.model_dump(), due=False)


@router.get("/equipment")
def list_equipment(store: Store) -> list[Equipment]:
    return list(store.equipment.values())


@router.patch("/equipment/{item_id}")
def update_battery(item_id: str, data: BatteryUpdate, store: Store) -> Equipment:
    with store.lock:
        item = store.equipment.get(item_id)
        if item is None:
            raise HTTPException(404, "equipment not found")
        if item.battery_pct is None:
            raise HTTPException(422, "this equipment has no battery")
        item.battery_pct = data.battery_pct
    return item


@router.post("/sortie/check")
def sortie_check(data: SortieIn, store: Store, log: Log) -> SortieCheck:
    """Can the explorer leave camp with this pack? Lists what is missing, flat or insufficient."""
    result = check_sortie(data, store.equipment)
    if not result.ready:
        log.warn("sortie not ready", component="checklist", warnings=result.warnings, duration_h=data.duration_h)
    return result
