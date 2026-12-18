import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  TrendingUp,
  Clock,
  Activity,
  Dumbbell,
  ArrowLeft,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthProvider';
import { useWorkoutStore } from '../stores/workoutStore';
import { persistActiveWorkout, fetchSessionById, fetchProfile } from '../services/workout.service';
import { generateWorkoutSummary } from '../services/openai.service';
import type { SessionAISummary } from '../types';

export default function WorkoutSummaryPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, session } = useAuth();
  const { workout, cancelWorkout, setPhase, markWorkoutSaved } = useWorkoutStore();

  const [sessionId, setSessionId] = useState<string | null>(() => workout?.sessionId ?? null);
  const [aiSummary, setAiSummary] = useState<SessionAISummary | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isPersisting, setIsPersisting] = useState(false);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState(0);
  const isSaving = useRef(false);

  // Sanitize exercises and sets so malformed/null items in localStorage never crash render
  const safeExercises = useMemo(() => {
    return (workout?.exercises ?? [])
      .filter((ex) => Boolean(ex && typeof ex === 'object'))
      .map((ex) => ({
        ...ex,
        sets: (ex.sets ?? [])
          .filter((s) => Boolean(s && typeof s === 'object'))
          .map((s) => ({
            ...s,
            reps: Number.isFinite(Number(s.reps)) ? Number(s.reps) : 0,
            weight_kg: Number.isFinite(Number(s.weight_kg)) ? Number(s.weight_kg) : 0,
          })),
      }));
  }, [workout]);

  // Safe duration calculation
  const parsedStart = workout?.startedAt ? new Date(workout.startedAt).getTime() : NaN;
  const durationSecs = Number.isFinite(parsedStart)
    ? Math.max(60, Math.floor((Date.now() - parsedStart) / 1000))
    : 3600;

  // Quick local metrics from store (shown immediately while persisting)
  const localExerciseCount = safeExercises.length;
  const localTotalSets = safeExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const localTotalVolume = safeExercises.reduce(
    (acc, ex) =>
      acc + ex.sets.reduce((sAcc, s) => sAcc + s.reps * s.weight_kg, 0),
    0
  );

  const performSave = async () => {
    if (!workout || !user || isSaving.current || sessionId || workout.sessionId) return;
    isSaving.current = true;
    setIsPersisting(true);
    setPersistenceError(null);

    try {
      const sanitizedForSave = {
        ...workout,
        exercises: safeExercises,
      };
      const sid = await persistActiveWorkout(user.id, sanitizedForSave, durationSecs);
      markWorkoutSaved(sid);
      setSessionId(sid);
      setIsPersisting(false);

      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      queryClient.invalidateQueries({ queryKey: ['sessions-history'] });
      queryClient.invalidateQueries({ queryKey: ['stats-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['personal-records'] });

      // Now generate AI summary in background
      setIsAiLoading(true);
      try {
        const [savedSession, userProfile] = await Promise.all([
          fetchSessionById(sid),
          fetchProfile(user.id).catch(() => null),
        ]);

        const result = await generateWorkoutSummary({
          session: savedSession,
          profile: userProfile,
          previousBests: {},
          anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
          accessToken: session?.access_token ?? '',
        });

        setAiSummary({
          id: '',
          session_id: sid,
          user_id: user.id,
          summary_text: result.summary_text,
          metrics_json: result.metrics,
          model_used: 'gpt-4o-mini',
          created_at: new Date().toISOString(),
        });
      } catch (err: any) {
        console.warn('AI summary error:', err);
        setAiError('No se pudo generar el análisis de IA por ahora. Los datos del entrenamiento sí están guardados con éxito.');
      } finally {
        setIsAiLoading(false);
      }
    } catch (err: any) {
      console.error('Persistence error:', err);
      const detail = err?.message ? ` (${err.message})` : '';
      setPersistenceError(
        `Hubo un problema al guardar el entrenamiento en la base de datos${detail}. Tus datos siguen intactos en esta pantalla. Por favor toca "Reintentar Guardar Ahora".`
      );
      setIsPersisting(false);
    } finally {
      isSaving.current = false;
    }
  };

  useEffect(() => {
    if (!workout || !user) return;
    if (workout.sessionId) {
      setSessionId(workout.sessionId);
      fetchSessionById(workout.sessionId)
        .then((saved) => {
          const existingAi = Array.isArray(saved.session_ai_summary)
            ? saved.session_ai_summary[0]
            : saved.session_ai_summary;
          if (existingAi) setAiSummary(existingAi);
        })
        .catch(() => {});
      return;
    }
    if (!sessionId) {
      performSave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout, user, retryTrigger]);

  const handleRetry = () => {
    isSaving.current = false;
    setRetryTrigger((prev) => prev + 1);
  };

  const handleBackToEdit = () => {
    setPhase('selecting_exercise');
    navigate('/workout/active', { replace: true });
  };

  const handleGoHome = () => {
    if (!sessionId && workout) {
      const confirmExit = window.confirm(
        '⚠️ ATENCIÓN: Tu entrenamiento todavía NO se ha guardado en la base de datos. Si sales ahora, podrías perderlo.\n\n¿Estás seguro de que deseas salir?'
      );
      if (!confirmExit) return;
    }
    cancelWorkout();
    navigate('/dashboard', { replace: true });
  };

  if (!workout) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col justify-center items-center p-6 gap-4">
        <p className="text-zinc-500 font-mono text-sm uppercase">Sesión no encontrada</p>
        <button
          onClick={handleGoHome}
          className="bg-lime-400 text-zinc-950 font-black px-6 py-3 rounded-xl uppercase"
        >
          Ir al Inicio
        </button>
      </div>
    );
  }

  const durationMins = Math.floor(durationSecs / 60);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-4 pb-12 font-sans max-w-lg mx-auto">
      {/* Header */}
      <header className="text-center py-8">
        <div
          className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 border ${
            persistenceError
              ? 'bg-red-500/10 border-red-500/30 text-red-400'
              : 'bg-lime-400/10 border-lime-400/20 text-lime-400'
          }`}
        >
          {persistenceError ? (
            <AlertTriangle className="w-10 h-10" />
          ) : (
            <CheckCircle2 className="w-10 h-10" />
          )}
        </div>
        <h1 className="text-3xl font-black uppercase tracking-tight leading-tight">
          Entrenamiento
          <br />
          Completado
        </h1>
        <p className="font-mono text-xs mt-2 uppercase tracking-widest">
          {isPersisting ? (
            <span className="text-yellow-400 animate-pulse">Guardando en la nube...</span>
          ) : sessionId ? (
            <span className="text-lime-400">✓ Guardado en base de datos</span>
          ) : persistenceError ? (
            <span className="text-red-400">⚠️ No sincronizado con la nube</span>
          ) : (
            ''
          )}
        </p>
      </header>

      {/* Persistence Error Alert & Retry */}
      {persistenceError && (
        <div className="mb-6 bg-red-950/40 border border-red-500/40 rounded-2xl p-4 text-center space-y-3">
          <p className="text-xs text-red-300 font-mono leading-relaxed">{persistenceError}</p>
          <button
            onClick={handleRetry}
            disabled={isPersisting}
            className="w-full bg-red-500 hover:bg-red-400 active:scale-95 text-zinc-950 font-black py-3 rounded-xl uppercase text-xs tracking-wider transition-all flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${isPersisting ? 'animate-spin' : ''}`} />
            {isPersisting ? 'Reintentando...' : 'Reintentar Guardar Ahora'}
          </button>
        </div>
      )}

      {/* Quick metrics */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        {[
          { icon: <Clock className="w-4 h-4" />, value: `${durationMins}`, unit: 'MIN', label: 'Duración' },
          { icon: <Activity className="w-4 h-4" />, value: localTotalVolume.toLocaleString(), unit: 'KG', label: 'Volumen' },
          { icon: <Dumbbell className="w-4 h-4" />, value: String(localExerciseCount), unit: '', label: 'Ejercicios' },
          { icon: <TrendingUp className="w-4 h-4" />, value: String(localTotalSets), unit: '', label: 'Series' },
        ].map(({ icon, value, unit, label }) => (
          <div key={label} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-zinc-500 mb-2 text-xs">
              {icon}
              <span className="font-bold uppercase tracking-wider">{label}</span>
            </div>
            <p className="font-mono text-2xl font-black text-zinc-100">
              {value}
              {unit && <span className="text-xs font-sans text-zinc-500 ml-1">{unit}</span>}
            </p>
          </div>
        ))}
      </div>

      {/* AI Summary */}
      <section className="mb-6 bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
        <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-3 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-lime-400" /> Análisis IA
        </h2>
        {isAiLoading ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-3 bg-zinc-800 rounded w-3/4" />
            <div className="h-3 bg-zinc-800 rounded w-full" />
            <div className="h-3 bg-zinc-800 rounded w-5/6" />
            <div className="h-3 bg-zinc-800 rounded w-4/5" />
          </div>
        ) : aiError ? (
          <p className="text-zinc-600 text-xs font-mono italic">{aiError}</p>
        ) : aiSummary?.summary_text ? (
          <p className="text-zinc-300 leading-relaxed text-sm border-l-2 border-lime-400/40 pl-3">
            {aiSummary.summary_text}
          </p>
        ) : (
          <p className="text-zinc-600 text-xs font-mono italic">
            Análisis no disponible. Verifica que la Edge Function esté desplegada.
          </p>
        )}
      </section>

      {/* Exercise breakdown */}
      <section className="mb-8">
        <h2 className="text-xs font-bold text-zinc-600 uppercase tracking-widest mb-3">
          Ejercicios
        </h2>
        <div className="space-y-2">
          {safeExercises.map((ex, idx) => (
            <div key={ex.tempId || idx} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              <h3 className="font-bold text-zinc-100 uppercase text-sm mb-2">
                {ex.exerciseName}
              </h3>
              <div className="space-y-1">
                {ex.sets.map((s, sIdx) => {
                  const isCardio =
                    ex.category === 'Cardio' ||
                    (s.duration_secs != null && !s.reps && !s.weight_kg);
                  return (
                    <div key={sIdx} className="flex justify-between text-xs font-mono text-zinc-500">
                      <span>{isCardio ? `Bloque ${sIdx + 1}` : `Serie ${sIdx + 1}`}</span>
                      <span className="text-zinc-300">
                        {isCardio
                          ? `${Math.max(1, Math.round((s.duration_secs ?? 0) / 60))} min${s.notes ? ` · ${s.notes}` : ''}`
                          : `${s.reps} reps × ${s.weight_kg} kg`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <div className="space-y-3">
        <button
          onClick={handleGoHome}
          className="w-full bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-black text-base py-5 rounded-2xl uppercase tracking-wide transition-colors flex items-center justify-center gap-2"
        >
          <ArrowLeft className="w-5 h-5" />
          Volver al Inicio
        </button>

        {!sessionId && (
          <button
            onClick={handleBackToEdit}
            className="w-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 font-bold text-xs py-3.5 rounded-xl uppercase tracking-wider transition-colors"
          >
            Seguir Editando Entrenamiento
          </button>
        )}
      </div>
    </div>
  );
}
