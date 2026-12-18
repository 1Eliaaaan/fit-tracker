import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  Clock,
  Activity,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Bot,
  Dumbbell,
  ListFilter,
  ChevronLeft,
  ChevronRight,
  Flame,
  X,
  Pencil,
  Trash2,
  Plus,
  Search,
  Check,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthProvider';
import {
  fetchSessionHistory,
  createManualSession,
  addSetToExistingExercise,
  addExerciseToExistingSession,
} from '../services/workout.service';
import { useWorkoutStore } from '../stores/workoutStore';
import { ALL_MUSCLE_GROUPS, searchExercises, MuscleGroup, ExerciseInfo } from '../data/exercises';

export default function HistoryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { workout } = useWorkoutStore();
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  // Calendar State
  const [currentCalendarDate, setCurrentCalendarDate] = useState(() => new Date());
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<string | null>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  const { data: sessions = [], isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['sessions-history', user?.id],
    queryFn: () => fetchSessionHistory(user!.id, 100),
    enabled: !!user?.id,
  });

  // Edit Set State
  const [editingSet, setEditingSet] = useState<{
    id: string;
    reps: number;
    weightKg: number;
    durationMins?: number | null;
    notes?: string | null;
    isCardio?: boolean;
    restSecs: number | null;
    exerciseName: string;
  } | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const unit = (localStorage.getItem('fit-tracker-unit') as 'kg' | 'lb') || 'kg';

  const handleEditSetClick = (
    setId: string,
    reps: number | null,
    weightKg: number | null,
    restSecs: number | null,
    exerciseName: string,
    durationSecs?: number | null,
    notes?: string | null,
    category?: string
  ) => {
    const isCardio = category === 'Cardio' || (durationSecs != null && reps == null && weightKg == null);
    const w = weightKg ?? 0;
    setEditingSet({
      id: setId,
      reps: reps ?? 0,
      weightKg: unit === 'lb' ? parseFloat((w * 2.20462).toFixed(2)) : w,
      durationMins: durationSecs != null ? Math.max(1, Math.round(durationSecs / 60)) : 20,
      notes: notes ?? '',
      isCardio,
      restSecs,
      exerciseName,
    });
  };

  const handleSaveSetEdit = async () => {
    if (!editingSet) return;
    try {
      setIsSavingEdit(true);
      const { updateExerciseSet } = await import('../services/workout.service');
      if (editingSet.isCardio) {
        await updateExerciseSet(editingSet.id, {
          reps: null,
          weight_kg: null,
          duration_secs: Math.max(1, editingSet.durationMins ?? 1) * 60,
          notes: editingSet.notes?.trim() || null,
          rest_secs: editingSet.restSecs,
        });
      } else {
        const finalWeightKg = unit === 'lb' ? parseFloat((editingSet.weightKg * 0.45359237).toFixed(2)) : editingSet.weightKg;
        await updateExerciseSet(editingSet.id, {
          reps: editingSet.reps,
          weight_kg: finalWeightKg,
          rest_secs: editingSet.restSecs,
        });
      }
      await refetch();
      setEditingSet(null);
    } catch (e) {
      alert("Error al actualizar serie");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteSet = async () => {
    if (!editingSet) return;
    if (!window.confirm("¿Estás seguro de que quieres eliminar esta serie?")) return;
    try {
      setIsSavingEdit(true);
      const { deleteExerciseSet } = await import('../services/workout.service');
      await deleteExerciseSet(editingSet.id);
      await refetch();
      setEditingSet(null);
    } catch (e) {
      alert("Error al eliminar serie");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteExercise = async (exerciseId: string, exerciseName: string) => {
    if (!window.confirm(`¿Estás seguro de que quieres eliminar el ejercicio ${exerciseName}?`)) return;
    try {
      const { deleteSessionExercise } = await import('../services/workout.service');
      await deleteSessionExercise(exerciseId);
      await refetch();
    } catch (e) {
      alert("Error al eliminar ejercicio");
    }
  };

  const handleDeleteSession = async (sessionId: string, dateStr: string) => {
    if (!window.confirm(`¿Estás seguro de que quieres eliminar TODA la sesión del ${dateStr}?\n\nEsta acción no se puede deshacer.`)) return;
    try {
      const { deleteWorkoutSession } = await import('../services/workout.service');
      await deleteWorkoutSession(sessionId);
      await refetch();
    } catch (e) {
      alert("Error al eliminar la sesión");
    }
  };

  // Manual Session State
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualDate, setManualDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [manualDuration, setManualDuration] = useState(60);
  const [manualExercises, setManualExercises] = useState<{
    tempId: string;
    exerciseId: string;
    exerciseName: string;
    category: string;
    sets: { reps: number; weight_kg: number; duration_secs?: number | null; notes?: string | null }[];
  }[]>([]);
  const [isSavingManual, setIsSavingManual] = useState(false);

  // Exercise Picker State (for adding exercises to manual session or existing sessions)
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerContext, setPickerContext] = useState<
    | { mode: 'manual' }
    | { mode: 'existing'; sessionId: string }
    | null
  >(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<MuscleGroup | null>(null);

  const handleOpenManualModal = (initialDate?: string) => {
    if (initialDate) setManualDate(initialDate);
    setIsManualModalOpen(true);
  };

  const handleAddExerciseToManual = (ex: ExerciseInfo) => {
    const isCardio = ex.category === 'Cardio';
    setManualExercises(prev => [
      ...prev,
      {
        tempId: crypto.randomUUID(),
        exerciseId: ex.id,
        exerciseName: ex.name,
        category: ex.category,
        sets: isCardio
          ? [{ reps: 0, weight_kg: 0, duration_secs: 20 * 60, notes: '' }]
          : [
              { reps: 10, weight_kg: 20 },
              { reps: 10, weight_kg: 20 },
              { reps: 10, weight_kg: 20 },
            ],
      },
    ]);
    setIsPickerOpen(false);
    setPickerSearch('');
  };

  const handleAddSetToManual = (tempId: string) => {
    setManualExercises(prev =>
      prev.map(ex => {
        if (ex.tempId !== tempId) return ex;
        const lastSet = ex.sets[ex.sets.length - 1];
        const isCardio = ex.category === 'Cardio';
        return {
          ...ex,
          sets: [
            ...ex.sets,
            isCardio
              ? { reps: 0, weight_kg: 0, duration_secs: lastSet?.duration_secs ?? 20 * 60, notes: '' }
              : { reps: lastSet?.reps ?? 10, weight_kg: lastSet?.weight_kg ?? 20 },
          ],
        };
      })
    );
  };

  const handleUpdateManualSet = (
    tempId: string,
    setIdx: number,
    field: 'reps' | 'weight_kg' | 'duration_secs' | 'notes',
    val: number | string
  ) => {
    setManualExercises(prev =>
      prev.map(ex => {
        if (ex.tempId !== tempId) return ex;
        const updatedSets = [...ex.sets];
        updatedSets[setIdx] = { ...updatedSets[setIdx], [field]: val };
        return { ...ex, sets: updatedSets };
      })
    );
  };

  const handleDeleteManualSet = (tempId: string, setIdx: number) => {
    setManualExercises(prev =>
      prev.map(ex => {
        if (ex.tempId !== tempId) return ex;
        return { ...ex, sets: ex.sets.filter((_, i) => i !== setIdx) };
      })
    );
  };

  const handleDeleteManualExercise = (tempId: string) => {
    setManualExercises(prev => prev.filter(ex => ex.tempId !== tempId));
  };

  const handleSaveManualSession = async () => {
    if (!user) return;
    if (manualExercises.length === 0) {
      alert("Por favor agrega al menos un ejercicio a la sesión.");
      return;
    }
    const hasSets = manualExercises.some(ex => ex.sets.length > 0);
    if (!hasSets) {
      alert("Por favor agrega al menos una serie a los ejercicios.");
      return;
    }

    try {
      setIsSavingManual(true);
      await createManualSession(user.id, manualDate, manualDuration, manualExercises);
      await refetch();
      setIsManualModalOpen(false);
      setManualExercises([]);
      setSelectedCalendarDay(manualDate);
    } catch (e: any) {
      console.error(e);
      alert("Error al guardar la sesión: " + (e.message || "Error desconocido"));
    } finally {
      setIsSavingManual(false);
    }
  };

  // Handlers for existing sessions in history
  const handleAddSetToExercise = async (
    sessionExerciseId: string,
    currentSetsCount: number,
    defaultReps: number,
    defaultWeightKg: number,
    category?: string,
    defaultDurationSecs?: number | null
  ) => {
    if (!user) return;
    try {
      const isCardio = category === 'Cardio';
      await addSetToExistingExercise(
        sessionExerciseId,
        user.id,
        currentSetsCount + 1,
        isCardio ? null : defaultReps,
        isCardio ? null : defaultWeightKg,
        isCardio
          ? { duration_secs: defaultDurationSecs ?? 20 * 60, rest_secs: null }
          : undefined
      );
      await refetch();
    } catch (e) {
      alert("Error al agregar serie");
    }
  };

  const handleOpenAddExerciseToExisting = (sessionId: string) => {
    setPickerContext({ mode: 'existing', sessionId });
    setIsPickerOpen(true);
  };

  const handleSelectPickerExercise = async (ex: ExerciseInfo) => {
    if (!pickerContext) return;
    if (pickerContext.mode === 'manual') {
      handleAddExerciseToManual(ex);
    } else if (pickerContext.mode === 'existing' && user) {
      try {
        const session = sessions.find((s: any) => s.id === pickerContext.sessionId);
        const orderIdx = (session?.session_exercises?.length || 0);
        const dbEx = await addExerciseToExistingSession(
          pickerContext.sessionId,
          user.id,
          ex.id,
          ex.name,
          ex.category,
          orderIdx
        );
        // Add 1 default set/block
        const isCardio = ex.category === 'Cardio';
        await addSetToExistingExercise(
          dbEx.id,
          user.id,
          1,
          isCardio ? null : 10,
          isCardio ? null : 20,
          isCardio ? { duration_secs: 20 * 60, rest_secs: null } : undefined
        );
        await refetch();
        setIsPickerOpen(false);
        setPickerSearch('');
      } catch (e) {
        alert("Error al agregar ejercicio a la sesión");
      }
    }
  };

  const filteredPickerExercises = useMemo(() => {
    let list = searchExercises(pickerSearch);
    if (pickerCategory) {
      list = list.filter(e => e.category === pickerCategory);
    }
    return list;
  }, [pickerSearch, pickerCategory]);

  // Group by week for list view
  const groupedSessions = useMemo(() => {
    return sessions.reduce((acc, session) => {
      const rawDate = session.started_at || session.created_at;
      const date = rawDate ? new Date(rawDate) : new Date();
      const validDate = isNaN(date.getTime()) ? new Date() : date;
      const now = new Date();
      const diffDays = Math.ceil(Math.abs(now.getTime() - validDate.getTime()) / (1000 * 60 * 60 * 24));

      let group = 'Más antiguo';
      if (diffDays <= 7) group = 'Esta semana';
      else if (diffDays <= 14) group = 'Semana pasada';

      if (!acc[group]) acc[group] = [];
      acc[group].push(session);
      return acc;
    }, {} as Record<string, any[]>);
  }, [sessions]);

  // Map of date string (YYYY-MM-DD) -> sessions[]
  const sessionsByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    sessions.forEach((s) => {
      const raw = s.started_at || s.created_at;
      if (raw) {
        const d = new Date(raw);
        if (!isNaN(d.getTime())) {
          const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          if (!map.has(dStr)) map.set(dStr, []);
          map.get(dStr)!.push(s);
        }
      }
    });
    return map;
  }, [sessions]);

  // Calendar month calculation
  const calendarYear = currentCalendarDate.getFullYear();
  const calendarMonth = currentCalendarDate.getMonth();

  const daysInMonth = useMemo(() => {
    return new Date(calendarYear, calendarMonth + 1, 0).getDate();
  }, [calendarYear, calendarMonth]);

  // Day of week of the 1st of month (0 = Sun, 1 = Mon ... adjust to Mon = 0)
  const firstDayOfWeek = useMemo(() => {
    const d = new Date(calendarYear, calendarMonth, 1).getDay();
    return d === 0 ? 6 : d - 1; // 0 for Monday, 6 for Sunday
  }, [calendarYear, calendarMonth]);

  const monthName = useMemo(() => {
    return new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(currentCalendarDate);
  }, [currentCalendarDate]);

  const handlePrevMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const selectedDaySessions = selectedCalendarDay ? (sessionsByDate.get(selectedCalendarDay) ?? []) : [];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-6 pb-24 font-sans max-w-2xl mx-auto">
      {/* Header */}
      <header className="mb-6 flex flex-col sm:flex-row justify-between sm:items-end gap-4">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-tight text-white flex items-center gap-2">
            <CalendarIcon className="w-6 h-6 text-lime-400" />
            Historial de Sesiones
          </h1>
          <p className="text-zinc-500 font-mono text-xs uppercase tracking-wider mt-1">
            Registro cronológico y calendario de entrenamientos
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => handleOpenManualModal(selectedCalendarDay || undefined)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-lime-400 hover:bg-lime-300 text-zinc-950 rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-lime-400/20 active:scale-95"
            title="Registrar sesión pasada manualmente"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            Registrar Sesión
          </button>

          {/* View Mode Switcher */}
          <div className="flex bg-zinc-900 border border-zinc-800 rounded-xl p-1">
            <button
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                viewMode === 'list'
                  ? 'bg-zinc-800 text-lime-400 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              Lista
            </button>
            <button
              onClick={() => setViewMode('calendar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                viewMode === 'calendar'
                  ? 'bg-zinc-800 text-lime-400 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendario
            </button>
          </div>

          {/* Refresh button */}
          <button
            onClick={() => refetch()}
            disabled={isRefetching}
            className="p-2 bg-zinc-900 border border-zinc-800 rounded-xl text-zinc-400 hover:text-lime-400 active:scale-95 transition-all"
            title="Recargar historial"
          >
            <RefreshCw className={`w-4 h-4 ${isRefetching ? 'animate-spin text-lime-400' : ''}`} />
          </button>
        </div>
      </header>

      {/* Banner de Entrenamiento Activo o Pendiente de Guardar */}
      {workout && !workout.sessionId && (workout.exercises ?? []).some((ex) => ex && ex.sets && ex.sets.filter(Boolean).length > 0) && (
        <div className="bg-lime-400/10 border border-lime-400/30 rounded-2xl p-4 flex items-center justify-between gap-3 mb-6 shadow-lg shadow-lime-400/5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-lime-400/20 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5 text-lime-400 animate-pulse" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black text-lime-400 uppercase tracking-wide truncate">
                Entrenamiento pendiente en teléfono
              </p>
              <p className="text-[11px] text-zinc-400 font-mono">
                {workout.exercises.length} {workout.exercises.length === 1 ? 'ejercicio registrado' : 'ejercicios registrados'}
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate(workout.phase === 'finished' ? '/workout/summary' : '/workout/active')}
            className="bg-lime-400 hover:bg-lime-300 text-zinc-950 font-black text-xs px-3.5 py-2.5 rounded-xl uppercase tracking-wider shrink-0 transition-all active:scale-95"
          >
            {workout.phase === 'finished' ? 'Guardar' : 'Continuar'}
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-zinc-900/60 rounded-2xl border border-zinc-800/80 animate-pulse" />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="bg-zinc-900 border border-zinc-800 border-dashed rounded-3xl p-10 text-center flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 flex items-center justify-center text-zinc-600 mb-4">
            <Dumbbell className="w-8 h-8" />
          </div>
          <h3 className="font-black text-zinc-200 uppercase text-base mb-1">Aún no hay entrenamientos</h3>
          <p className="text-xs text-zinc-500 max-w-xs font-mono">
            Inicia tu primer entrenamiento desde la pantalla de Inicio para que tus métricas y análisis de IA aparezcan aquí.
          </p>
        </div>
      ) : viewMode === 'calendar' ? (
        // ─────────────────────────────────────────────────────────────
        // CALENDAR VIEW
        // ─────────────────────────────────────────────────────────────
        <div className="space-y-6">
          {/* Month Navigator */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5">
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={handlePrevMonth}
                className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <h2 className="text-base font-black uppercase text-white tracking-wide capitalize">
                {monthName}
              </h2>

              <button
                onClick={handleNextMonth}
                className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Day of Week Headers (Mon - Sun) */}
            <div className="grid grid-cols-7 gap-1 text-center mb-2">
              {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d, i) => (
                <span key={i} className="text-[10px] font-mono font-bold text-zinc-500 uppercase">
                  {d}
                </span>
              ))}
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {/* Empty leading cells */}
              {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                <div key={`empty-${i}`} className="h-12 md:h-14" />
              ))}

              {/* Days of month */}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const dateStr = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const hasSession = sessionsByDate.has(dateStr);
                const isSelected = selectedCalendarDay === dateStr;
                const isToday = dateStr === new Date().toISOString().split('T')[0];

                return (
                  <button
                    key={dateStr}
                    onClick={() => setSelectedCalendarDay(dateStr)}
                    className={`h-12 md:h-14 rounded-2xl flex flex-col items-center justify-center relative transition-all border ${
                      isSelected
                        ? 'border-lime-400 bg-lime-400/20 text-lime-400 font-black'
                        : hasSession
                        ? 'border-lime-400/40 bg-zinc-800/90 text-white hover:border-lime-400'
                        : 'border-transparent bg-zinc-950/40 text-zinc-500 hover:bg-zinc-800/40 hover:text-zinc-300'
                    }`}
                  >
                    <span className={`text-xs font-mono font-bold ${isToday ? 'underline decoration-lime-400 underline-offset-2' : ''}`}>
                      {dayNum}
                    </span>

                    {/* Workout Indicator Flame / Dot */}
                    {hasSession && (
                      <div className="flex items-center gap-0.5 mt-0.5">
                        <Flame className="w-3 h-3 text-lime-400 fill-lime-400" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Date Details */}
          {selectedCalendarDay && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-1.5">
                  <CalendarIcon className="w-3.5 h-3.5 text-lime-400" />
                  {new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(
                    new Date(`${selectedCalendarDay}T12:00:00`)
                  )}
                </h3>
                <span className="text-[11px] font-mono text-zinc-500">
                  {selectedDaySessions.length} {selectedDaySessions.length === 1 ? 'sesión' : 'sesiones'}
                </span>
              </div>

              {selectedDaySessions.length === 0 ? (
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center text-zinc-500 font-mono text-xs flex flex-col items-center gap-3">
                  <p>No hay entrenamientos registrados en esta fecha.</p>
                  <button
                    onClick={() => handleOpenManualModal(selectedCalendarDay)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-lime-400 hover:bg-lime-300 text-zinc-950 font-black rounded-xl text-xs uppercase tracking-wider transition-all shadow-md shadow-lime-400/10 active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    Registrar entreno en esta fecha
                  </button>
                </div>
              ) : (
                selectedDaySessions.map((session: any) =>
                  renderSessionCard(
                    session,
                    expandedSessionId,
                    setExpandedSessionId,
                    handleEditSetClick,
                    handleDeleteExercise,
                    handleDeleteSession,
                    handleAddSetToExercise,
                    handleOpenAddExerciseToExisting
                  )
                )
              )}
            </div>
          )}
        </div>
      ) : (
        // ─────────────────────────────────────────────────────────────
        // LIST VIEW (Semanal)
        // ─────────────────────────────────────────────────────────────
        <div className="space-y-8">
          {Object.entries(groupedSessions).map(([group, groupSessions]) => (
            <div key={group}>
              <h2 className="text-[11px] font-bold text-zinc-500 uppercase tracking-widest mb-3 px-1">
                {group}
              </h2>
              <div className="space-y-3">
                {groupSessions.map((session: any) =>
                  renderSessionCard(
                    session,
                    expandedSessionId,
                    setExpandedSessionId,
                    handleEditSetClick,
                    handleDeleteExercise,
                    handleDeleteSession,
                    handleAddSetToExercise,
                    handleOpenAddExerciseToExisting
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Set Modal */}
      <AnimatePresence>
        {editingSet && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end md:items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              className="bg-zinc-900 border border-zinc-800 w-full max-w-md rounded-3xl p-6 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h3 className="font-black text-white uppercase text-base">
                    {editingSet.isCardio ? 'Editar Cardio' : 'Editar Serie'}
                  </h3>
                  <p className="text-xs text-zinc-500 font-mono mt-0.5">
                    {editingSet.exerciseName}
                  </p>
                </div>
                <button
                  onClick={() => setEditingSet(null)}
                  className="p-1 text-zinc-500 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {editingSet.isCardio ? (
                <div className="space-y-3">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-1">
                      Duración (Minutos)
                    </label>
                    <div className="flex items-center gap-1 bg-zinc-800 rounded-xl p-1">
                      <button
                        onClick={() => setEditingSet(prev => prev ? { ...prev, durationMins: Math.max(1, (prev.durationMins ?? 20) - 1) } : null)}
                        className="w-9 h-9 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        value={editingSet.durationMins ?? 20}
                        onChange={(e) => setEditingSet(prev => prev ? { ...prev, durationMins: Math.max(1, parseInt(e.target.value) || 1) } : null)}
                        className="w-full text-center bg-transparent font-mono text-xl font-bold text-lime-400 focus:outline-none"
                      />
                      <button
                        onClick={() => setEditingSet(prev => prev ? { ...prev, durationMins: (prev.durationMins ?? 20) + 1 } : null)}
                        className="w-9 h-9 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-1">
                      Distancia / Nivel / Nota (opcional)
                    </label>
                    <input
                      type="text"
                      value={editingSet.notes ?? ''}
                      onChange={(e) => setEditingSet(prev => prev ? { ...prev, notes: e.target.value } : null)}
                      placeholder="Ej: 3.5 km · Nivel 8"
                      className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-lime-400"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-1">
                      Reps
                    </label>
                    <div className="flex items-center gap-1 bg-zinc-800 rounded-xl p-1">
                      <button
                        onClick={() => setEditingSet(prev => prev ? { ...prev, reps: Math.max(0, prev.reps - 1) } : null)}
                        className="w-9 h-9 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        value={editingSet.reps}
                        onChange={(e) => setEditingSet(prev => prev ? { ...prev, reps: Math.max(0, parseInt(e.target.value) || 0) } : null)}
                        className="w-full text-center bg-transparent font-mono text-xl font-bold text-lime-400 focus:outline-none"
                      />
                      <button
                        onClick={() => setEditingSet(prev => prev ? { ...prev, reps: prev.reps + 1 } : null)}
                        className="w-9 h-9 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-1">
                      Peso ({unit.toUpperCase()})
                    </label>
                    <div className="flex items-center gap-1 bg-zinc-800 rounded-xl p-1">
                      <button
                        onClick={() => setEditingSet(prev => prev ? { ...prev, weightKg: Math.max(0, parseFloat((prev.weightKg - 2.5).toFixed(2))) } : null)}
                        className="w-9 h-9 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        step="0.5"
                        value={editingSet.weightKg}
                        onChange={(e) => setEditingSet(prev => prev ? { ...prev, weightKg: Math.max(0, parseFloat(e.target.value) || 0) } : null)}
                        className="w-full text-center bg-transparent font-mono text-xl font-bold text-lime-400 focus:outline-none"
                      />
                      <button
                        onClick={() => setEditingSet(prev => prev ? { ...prev, weightKg: parseFloat((prev.weightKg + 2.5).toFixed(2)) } : null)}
                        className="w-9 h-9 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleDeleteSet}
                  disabled={isSavingEdit}
                  className="p-3.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl transition-colors"
                  title="Eliminar serie"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setEditingSet(null)}
                  className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold py-3.5 rounded-xl uppercase text-xs"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveSetEdit}
                  disabled={isSavingEdit}
                  className="flex-1 bg-lime-400 hover:bg-lime-300 disabled:opacity-50 text-zinc-950 font-black py-3.5 rounded-xl uppercase text-xs shadow-md shadow-lime-400/20"
                >
                  {isSavingEdit ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Manual Session Modal */}
      <AnimatePresence>
        {isManualModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end md:items-center justify-center p-2 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              className="bg-zinc-900 border border-zinc-800 w-full max-w-lg rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3 shrink-0">
                <div>
                  <h3 className="font-black text-white uppercase text-base flex items-center gap-2">
                    <CalendarIcon className="w-4 h-4 text-lime-400" />
                    Registrar Sesión Pasada
                  </h3>
                  <p className="text-xs text-zinc-500 font-mono mt-0.5">
                    Agrega los entrenamientos anteriores que faltan en tu historial
                  </p>
                </div>
                <button
                  onClick={() => setIsManualModalOpen(false)}
                  className="p-1 text-zinc-500 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Form Content */}
              <div className="space-y-4 overflow-y-auto flex-1 pr-1">
                {/* Date & Duration */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block mb-1">
                      Fecha del Entrenamiento
                    </label>
                    <input
                      type="date"
                      value={manualDate}
                      onChange={(e) => setManualDate(e.target.value)}
                      className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-lime-400"
                    />
                    <div className="flex gap-1.5 mt-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setManualDate('2026-10-19')}
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border transition-colors ${
                          manualDate === '2026-10-19'
                            ? 'bg-lime-400 text-zinc-950 font-bold border-lime-400'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-lime-400 border-lime-400/20'
                        }`}
                      >
                        Lunes 19 Oct
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualDate('2026-10-21')}
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border transition-colors ${
                          manualDate === '2026-10-21'
                            ? 'bg-lime-400 text-zinc-950 font-bold border-lime-400'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-lime-400 border-lime-400/20'
                        }`}
                      >
                        Miércoles 21 Oct
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block mb-1">
                      Duración estimada (minutos)
                    </label>
                    <div className="flex items-center gap-1 bg-zinc-800 border border-zinc-700 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => setManualDuration(d => Math.max(10, d - 10))}
                        className="w-8 h-8 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        value={manualDuration}
                        onChange={(e) => setManualDuration(Math.max(1, parseInt(e.target.value) || 0))}
                        className="w-full text-center bg-transparent font-mono text-base font-bold text-lime-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setManualDuration(d => d + 10)}
                        className="w-8 h-8 rounded-lg bg-zinc-700 text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Exercises Section */}
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-black text-zinc-300 uppercase tracking-wider">
                      Ejercicios Realizados ({manualExercises.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPickerContext({ mode: 'manual' });
                        setIsPickerOpen(true);
                      }}
                      className="text-xs font-bold text-lime-400 hover:text-lime-300 flex items-center gap-1 bg-lime-400/10 border border-lime-400/30 px-2.5 py-1 rounded-lg transition-colors active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      Agregar Ejercicio
                    </button>
                  </div>

                  {manualExercises.length === 0 ? (
                    <div
                      onClick={() => {
                        setPickerContext({ mode: 'manual' });
                        setIsPickerOpen(true);
                      }}
                      className="border border-dashed border-zinc-800 hover:border-lime-400/40 rounded-2xl p-6 text-center cursor-pointer transition-colors bg-zinc-950/40"
                    >
                      <Dumbbell className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                      <p className="text-xs font-bold text-zinc-400">No has agregado ejercicios todavía</p>
                      <p className="text-[11px] text-zinc-600 mt-1">Toca aquí para seleccionar de la biblioteca</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {manualExercises.map((ex) => (
                        <div key={ex.tempId} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-white uppercase">{ex.exerciseName}</span>
                              <span className="text-[10px] font-mono text-lime-400 bg-lime-400/10 px-1.5 py-0.5 rounded">
                                {ex.category}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteManualExercise(ex.tempId)}
                              className="text-zinc-500 hover:text-red-400 p-1 transition-colors"
                              title="Eliminar ejercicio"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Sets list */}
                          <div className="space-y-1.5">
                            {ex.sets.map((set, sIdx) => (
                              <div key={sIdx} className="flex items-center gap-2 bg-zinc-900 px-2.5 py-1.5 rounded-xl text-xs font-mono">
                                <span className="text-zinc-500 text-[11px] w-6">#{sIdx + 1}</span>
                                {ex.category === 'Cardio' ? (
                                  <>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={1}
                                        value={Math.max(1, Math.round((set.duration_secs ?? 1200) / 60))}
                                        onChange={(e) =>
                                          handleUpdateManualSet(
                                            ex.tempId,
                                            sIdx,
                                            'duration_secs',
                                            Math.max(1, parseInt(e.target.value) || 1) * 60
                                          )
                                        }
                                        className="w-14 bg-zinc-800 text-center rounded px-1 py-0.5 text-lime-400 font-bold"
                                      />
                                      <span className="text-zinc-500 text-[11px]">min</span>
                                    </div>
                                    <input
                                      type="text"
                                      value={set.notes ?? ''}
                                      onChange={(e) => handleUpdateManualSet(ex.tempId, sIdx, 'notes', e.target.value)}
                                      placeholder="Nota/km (opc.)"
                                      className="flex-1 min-w-0 bg-zinc-800 rounded px-2 py-0.5 text-white text-[11px] placeholder-zinc-600 focus:outline-none"
                                    />
                                  </>
                                ) : (
                                  <>
                                    <div className="flex items-center gap-1 flex-1">
                                      <input
                                        type="number"
                                        value={set.reps}
                                        onChange={(e) => handleUpdateManualSet(ex.tempId, sIdx, 'reps', Math.max(0, parseInt(e.target.value) || 0))}
                                        className="w-12 bg-zinc-800 text-center rounded px-1 py-0.5 text-white font-bold"
                                      />
                                      <span className="text-zinc-500 text-[11px]">reps</span>
                                    </div>
                                    <span className="text-zinc-600">×</span>
                                    <div className="flex items-center gap-1 flex-1">
                                      <input
                                        type="number"
                                        step="0.5"
                                        value={set.weight_kg}
                                        onChange={(e) => handleUpdateManualSet(ex.tempId, sIdx, 'weight_kg', Math.max(0, parseFloat(e.target.value) || 0))}
                                        className="w-14 bg-zinc-800 text-center rounded px-1 py-0.5 text-lime-400 font-bold"
                                      />
                                      <span className="text-zinc-500 text-[11px]">kg</span>
                                    </div>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteManualSet(ex.tempId, sIdx)}
                                  className="text-zinc-600 hover:text-red-400 p-1"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleAddSetToManual(ex.tempId)}
                            className="text-[11px] font-bold text-zinc-400 hover:text-lime-400 flex items-center gap-1 pt-1 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" /> {ex.category === 'Cardio' ? 'Agregar Bloque' : 'Agregar Serie'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex gap-2 pt-2 border-t border-zinc-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold py-3.5 rounded-xl uppercase text-xs transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveManualSession}
                  disabled={isSavingManual || manualExercises.length === 0}
                  className="flex-1 bg-lime-400 hover:bg-lime-300 disabled:opacity-50 text-zinc-950 font-black py-3.5 rounded-xl uppercase text-xs shadow-md shadow-lime-400/20 flex items-center justify-center gap-1.5 transition-all"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  {isSavingManual ? 'Guardando...' : 'Guardar en Historial'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Exercise Picker Modal */}
      <AnimatePresence>
        {isPickerOpen && (
          <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-end md:items-center justify-center p-2 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              className="bg-zinc-900 border border-zinc-800 w-full max-w-md rounded-3xl p-5 space-y-4 shadow-2xl max-h-[85vh] flex flex-col"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3 shrink-0">
                <div>
                  <h3 className="font-black text-white uppercase text-base">
                    Seleccionar Ejercicio
                  </h3>
                  <p className="text-xs text-zinc-500 font-mono mt-0.5">
                    {pickerContext?.mode === 'existing' ? 'Agregar a la sesión seleccionada' : 'Agregar a la nueva sesión manual'}
                  </p>
                </div>
                <button
                  onClick={() => setIsPickerOpen(false)}
                  className="p-1 text-zinc-500 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Search Bar */}
              <div className="relative shrink-0">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar ejercicio..."
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-lime-400"
                />
              </div>

              {/* Muscle Group Pills */}
              <div className="flex gap-1.5 overflow-x-auto pb-1 shrink-0 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setPickerCategory(null)}
                  className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg shrink-0 transition-all ${
                    pickerCategory === null
                      ? 'bg-lime-400 text-zinc-950 font-black'
                      : 'bg-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  Todos
                </button>
                {ALL_MUSCLE_GROUPS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPickerCategory(cat === pickerCategory ? null : cat)}
                    className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg shrink-0 transition-all ${
                      pickerCategory === cat
                        ? 'bg-lime-400 text-zinc-950 font-black'
                        : 'bg-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Exercise List */}
              <div className="space-y-1.5 overflow-y-auto flex-1 pr-1">
                {filteredPickerExercises.slice(0, 60).map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => handleSelectPickerExercise(ex)}
                    className="w-full bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800/80 hover:border-lime-400/40 rounded-xl p-3 flex items-center justify-between text-left transition-all active:scale-[0.98]"
                  >
                    <div>
                      <p className="text-xs font-bold text-white uppercase">{ex.name}</p>
                      <p className="text-[10px] font-mono text-zinc-500 mt-0.5">{ex.category}</p>
                    </div>
                    <span className="text-xs text-lime-400 font-bold bg-lime-400/10 w-6 h-6 rounded-lg flex items-center justify-center">+</span>
                  </button>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Reusable Session Card with Accordion & Details
// ─────────────────────────────────────────────────────────────
function renderSessionCard(
  session: any,
  expandedId: string | null,
  setExpandedId: (id: string | null) => void,
  onEditSet?: (
    setId: string,
    reps: number | null,
    weightKg: number | null,
    restSecs: number | null,
    exerciseName: string,
    durationSecs?: number | null,
    notes?: string | null,
    category?: string
  ) => void,
  onDeleteExercise?: (exerciseId: string, exerciseName: string) => void,
  onDeleteSession?: (sessionId: string, dateStr: string) => void,
  onAddSetToExercise?: (
    sessionExerciseId: string,
    currentSetsCount: number,
    defaultReps: number,
    defaultWeightKg: number,
    category?: string,
    defaultDurationSecs?: number | null
  ) => void,
  onAddExerciseToSession?: (sessionId: string) => void
) {
  const rawDate = session.started_at || session.created_at;
  const date = rawDate ? new Date(rawDate) : new Date();
  const validDate = isNaN(date.getTime()) ? new Date() : date;
  const isExpanded = expandedId === session.id;

  const exercisesList = session.session_exercises ?? session.exercises ?? [];
  const totalVolume = exercisesList.reduce(
    (acc: number, ex: any) =>
      acc +
      (ex.exercise_sets ?? ex.sets ?? []).reduce(
        (sAcc: number, set: any) => sAcc + (set.reps ?? 0) * (set.weight_kg ?? 0),
        0
      ),
    0
  );
  const totalSets = exercisesList.reduce(
    (acc: number, ex: any) => acc + (ex.exercise_sets ?? ex.sets ?? []).length,
    0
  );
  const durationMins = Math.max(1, Math.round((session.duration_secs ?? 0) / 60));

  const aiSummary = Array.isArray(session.session_ai_summary)
    ? session.session_ai_summary[0]
    : session.session_ai_summary;

  return (
    <div
      key={session.id}
      className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700/80 rounded-2xl p-4 md:p-5 transition-all"
    >
      {/* Card Header */}
      <div
        onClick={() => setExpandedId(isExpanded ? null : session.id)}
        className="flex justify-between items-start cursor-pointer select-none"
      >
        <div className="flex-1 min-w-0 pr-3">
          <h3 className="font-black text-zinc-100 uppercase tracking-tight text-sm md:text-base capitalize">
            {new Intl.DateTimeFormat('es-ES', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }).format(validDate)}
          </h3>
          <div className="flex items-center gap-3 text-zinc-500 text-xs font-mono mt-1.5 flex-wrap">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-zinc-400" /> {durationMins}m
            </span>
            <span className="flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-zinc-400" /> {exercisesList.length} ej.
            </span>
            <span className="text-zinc-600">·</span>
            <span>{totalSets} series</span>
          </div>
        </div>

        <div className="text-right flex items-center gap-2 md:gap-3">
          <div>
            <span className="block font-mono text-xl font-black text-lime-400">
              {totalVolume.toLocaleString()}
            </span>
            <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
              KG VOL
            </span>
          </div>
          {onDeleteSession && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDeleteSession(session.id, validDate.toLocaleDateString());
              }}
              className="p-2 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors ml-1"
              title="Eliminar sesión completa"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <div className="p-1 text-zinc-500">
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>
      </div>

      {/* Exercise names tags */}
      {exercisesList.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-zinc-800/80">
          {exercisesList.map((ex: any, idx: number) => (
            <span
              key={idx}
              className="text-[11px] font-mono bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded-md"
            >
              {ex.exercise_name}
            </span>
          ))}
        </div>
      )}

      {/* AI Summary Snippet (if exists) */}
      {aiSummary?.summary_text && (
        <div className="mt-3 p-3 rounded-xl bg-lime-400/5 border border-lime-400/20 text-xs text-zinc-300 flex items-start gap-2">
          <Bot className="w-4 h-4 text-lime-400 flex-shrink-0 mt-0.5" />
          <p className={`${isExpanded ? '' : 'line-clamp-2'} italic leading-relaxed whitespace-pre-wrap`}>
            "{aiSummary.summary_text}"
          </p>
        </div>
      )}

      {/* Expanded Sets Breakdown */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="mt-4 pt-3 border-t border-zinc-800 space-y-3 overflow-hidden"
          >
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block">
              Detalle del entrenamiento:
            </span>
            {exercisesList.map((ex: any, exIdx: number) => {
              const sets = ex.exercise_sets ?? ex.sets ?? [];
              return (
                <div key={exIdx} className="bg-zinc-950/80 rounded-xl p-3 border border-zinc-800/60">
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-bold text-xs text-white uppercase">{ex.exercise_name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-lime-400 bg-lime-400/10 px-1.5 py-0.5 rounded">
                        {ex.category}
                      </span>
                      {onDeleteExercise && ex.id && (
                        <button onClick={(e) => { e.stopPropagation(); onDeleteExercise(ex.id, ex.exercise_name); }} className="text-zinc-500 hover:text-red-400 transition-colors p-1" title="Eliminar ejercicio">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {sets.map((s: any, sIdx: number) => {
                      const isCardioSet = ex.category === 'Cardio' || (s.duration_secs != null && s.reps == null && s.weight_kg == null);
                      return (
                        <div 
                          key={sIdx}
                          onClick={() => {
                            if (onEditSet && s.id) {
                              onEditSet(s.id, s.reps, s.weight_kg, s.rest_secs, ex.exercise_name, s.duration_secs, s.notes, ex.category);
                            }
                          }}
                          className={`text-[11px] font-mono text-zinc-400 bg-zinc-900 px-2 py-1.5 rounded flex items-center justify-between ${onEditSet && s.id ? 'cursor-pointer hover:bg-zinc-800 active:scale-95 transition-all' : ''}`}
                        >
                          <div>
                            <span className="text-zinc-600 mr-1">#{s.set_number || sIdx + 1}</span>
                            {isCardioSet ? (
                              <>
                                <span className="text-zinc-200 font-bold">
                                  {Math.max(1, Math.round((s.duration_secs ?? 0) / 60))} min
                                </span>
                                {s.notes && (
                                  <span className="text-zinc-400 text-[10px] block truncate max-w-[110px]">{s.notes}</span>
                                )}
                              </>
                            ) : (
                              <>
                                <span className="text-zinc-200 font-bold">{s.reps}r</span> × <span className="text-zinc-200 font-bold">{s.weight_kg}kg</span>
                              </>
                            )}
                            {s.rest_secs != null && (
                              <span className="text-cyan-400/80 text-[10px] block">⏱ {s.rest_secs}s</span>
                            )}
                          </div>
                          {onEditSet && s.id && (
                            <Pencil className="w-3 h-3 text-zinc-600" />
                          )}
                        </div>
                      );
                    })}

                    {onAddSetToExercise && ex.id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const lastSet = sets[sets.length - 1];
                          onAddSetToExercise(
                            ex.id,
                            sets.length,
                            lastSet?.reps ?? 10,
                            lastSet?.weight_kg ?? 20,
                            ex.category,
                            lastSet?.duration_secs ?? 20 * 60
                          );
                        }}
                        className="text-[11px] font-mono text-zinc-400 hover:text-lime-400 bg-zinc-900/60 hover:bg-lime-400/10 border border-dashed border-zinc-700/80 hover:border-lime-400/40 px-2 py-2 rounded flex items-center justify-center gap-1 transition-all active:scale-95"
                        title={ex.category === 'Cardio' ? 'Agregar nuevo bloque' : 'Agregar nueva serie a este ejercicio'}
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{ex.category === 'Cardio' ? 'Bloque' : 'Serie'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {onAddExerciseToSession && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddExerciseToSession(session.id);
                }}
                className="w-full py-2.5 bg-zinc-950/60 hover:bg-zinc-800/80 border border-dashed border-zinc-700/80 hover:border-lime-400/50 rounded-xl text-xs font-bold text-zinc-400 hover:text-lime-400 flex items-center justify-center gap-1.5 transition-all"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                Agregar Ejercicio a esta sesión
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
