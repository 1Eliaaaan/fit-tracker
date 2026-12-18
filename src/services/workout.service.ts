import { supabase } from '../lib/supabase';
import type {
  WorkoutSession,
  SessionExercise,
  ExerciseSet,
  SessionWithDetails,
  UserProfile,
  BodyWeight,
} from '../types';
import type { ActiveWorkout } from '../types';

// ─── Sesiones ──────────────────────────────────────────────────

export async function createSession(userId: string): Promise<WorkoutSession> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .insert({ user_id: userId, started_at: new Date().toISOString() })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function finishSession(
  sessionId: string,
  durationSecs: number
): Promise<WorkoutSession> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .update({ finished_at: new Date().toISOString(), duration_secs: durationSecs })
    .eq('id', sessionId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSession(sessionId: string): Promise<void> {
  const { error } = await supabase
    .from('workout_sessions')
    .delete()
    .eq('id', sessionId);
  if (error) throw error;
}

export async function fetchSessionHistory(
  userId: string,
  limit = 50
): Promise<SessionWithDetails[]> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .select(`
      *,
      session_exercises (
        *,
        exercise_sets ( * )
      ),
      session_ai_summary ( * )
    `)
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  // Filtrar sesiones vacías (sin ejercicios completados)
  const validSessions = (data ?? []).filter((s: any) => {
    const exercises = s.session_exercises ?? [];
    return exercises.length > 0;
  });

  // Auto-curar en segundo plano las sesiones huérfanas que no tengan finished_at
  validSessions.forEach((s: any) => {
    if (!s.finished_at) {
      const durationSecs = s.duration_secs || 3600;
      const finishedAt = new Date(new Date(s.started_at).getTime() + durationSecs * 1000).toISOString();
      s.finished_at = finishedAt;
      s.duration_secs = durationSecs;
      supabase
        .from('workout_sessions')
        .update({ finished_at: finishedAt, duration_secs: durationSecs })
        .eq('id', s.id)
        .then();
    }
  });

  return validSessions as SessionWithDetails[];
}

export async function fetchSessionById(sessionId: string): Promise<SessionWithDetails> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .select(`
      *,
      session_exercises (
        *,
        exercise_sets ( * )
      ),
      session_ai_summary ( * )
    `)
    .eq('id', sessionId)
    .single();
  if (error) throw error;
  return data as SessionWithDetails;
}

// ─── Ejercicios de sesión ──────────────────────────────────────

export async function addSessionExercise(
  sessionId: string,
  userId: string,
  exerciseId: string,
  exerciseName: string,
  category: string,
  orderIndex: number
): Promise<SessionExercise> {
  const { data, error } = await supabase
    .from('session_exercises')
    .insert({
      session_id: sessionId,
      user_id: userId,
      exercise_id: exerciseId,
      exercise_name: exerciseName,
      category,
      order_index: orderIndex,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ─── Series ────────────────────────────────────────────────────

export async function addExerciseSet(
  sessionExerciseId: string,
  userId: string,
  set: {
    set_number: number;
    reps: number | null;
    weight_kg: number | null;
    duration_secs?: number | null;
    rest_secs?: number | null;
    rpe?: number | null;
    notes?: string | null;
  }
): Promise<ExerciseSet> {
  const { data, error } = await supabase
    .from('exercise_sets')
    .insert({ session_exercise_id: sessionExerciseId, user_id: userId, ...set })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateExerciseSet(
  setId: string,
  updates: Partial<Pick<ExerciseSet, 'reps' | 'weight_kg' | 'duration_secs' | 'rest_secs' | 'rpe' | 'notes'>>
): Promise<ExerciseSet> {
  const { data, error } = await supabase
    .from('exercise_sets')
    .update(updates)
    .eq('id', setId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ─── Creación y Adición Manual a Sesiones ────────────────────────

export async function createManualSession(
  userId: string,
  dateStr: string,
  durationMins: number,
  exercises: {
    exerciseId: string;
    exerciseName: string;
    category: string;
    sets: { reps: number; weight_kg: number; duration_secs?: number | null; notes?: string | null }[];
  }[]
): Promise<string> {
  const startedAt = new Date(`${dateStr}T10:00:00`).toISOString();
  const durationSecs = Math.max(1, durationMins) * 60;
  const finishedAt = new Date(new Date(startedAt).getTime() + durationSecs * 1000).toISOString();

  // 1. Insert session
  const { data: session, error: sErr } = await supabase
    .from('workout_sessions')
    .insert({
      user_id: userId,
      started_at: startedAt,
      finished_at: finishedAt,
      duration_secs: durationSecs,
      notes: 'Sesión registrada manualmente',
    })
    .select()
    .single();
  if (sErr) throw sErr;

  const sessionId = session.id;

  // 2. Insert exercises and sets
  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i];
    const isCardio = ex.category === 'Cardio';
    const { data: dbEx, error: exErr } = await supabase
      .from('session_exercises')
      .insert({
        session_id: sessionId,
        user_id: userId,
        exercise_id: ex.exerciseId,
        exercise_name: ex.exerciseName,
        category: ex.category,
        order_index: i,
      })
      .select()
      .single();
    if (exErr) throw exErr;

    if (ex.sets && ex.sets.length > 0) {
      const setsPayload = ex.sets.map((s, sIdx) => ({
        session_exercise_id: dbEx.id,
        user_id: userId,
        set_number: sIdx + 1,
        reps: isCardio ? null : s.reps,
        weight_kg: isCardio ? null : s.weight_kg,
        duration_secs: s.duration_secs ?? null,
        notes: s.notes ?? null,
        rest_secs: isCardio ? null : 90,
      }));

      const { error: setsErr } = await supabase
        .from('exercise_sets')
        .insert(setsPayload);
      if (setsErr) throw setsErr;
    }
  }

  return sessionId;
}

export async function addSetToExistingExercise(
  sessionExerciseId: string,
  userId: string,
  setNumber: number,
  reps: number | null,
  weight_kg: number | null,
  options?: { duration_secs?: number | null; notes?: string | null; rest_secs?: number | null }
): Promise<ExerciseSet> {
  return await addExerciseSet(sessionExerciseId, userId, {
    set_number: setNumber,
    reps,
    weight_kg,
    duration_secs: options?.duration_secs ?? null,
    notes: options?.notes ?? null,
    rest_secs: options?.rest_secs !== undefined ? options.rest_secs : 90,
  });
}

export async function addExerciseToExistingSession(
  sessionId: string,
  userId: string,
  exerciseId: string,
  exerciseName: string,
  category: string,
  orderIndex: number
): Promise<SessionExercise> {
  return await addSessionExercise(
    sessionId,
    userId,
    exerciseId,
    exerciseName,
    category,
    orderIndex
  );
}

// ─── Delete functions ────────────────────────────────────────────

export async function deleteWorkoutSession(sessionId: string): Promise<void> {
  // Cascading deletes for exercises and sets should ideally be handled by Supabase FK constraints (ON DELETE CASCADE),
  // but to be safe we can let Supabase handle it or delete them manually. Assuming CASCADE is configured.
  // Wait, in previous step I did manual cascade for sets. Let's do manual cascade here just in case.
  const { data: exercises } = await supabase.from('session_exercises').select('id').eq('session_id', sessionId);
  if (exercises && exercises.length > 0) {
    const exIds = exercises.map(ex => ex.id);
    await supabase.from('exercise_sets').delete().in('session_exercise_id', exIds);
    await supabase.from('session_exercises').delete().in('id', exIds);
  }
  await supabase.from('session_ai_summary').delete().eq('session_id', sessionId);
  
  const { error } = await supabase.from('workout_sessions').delete().eq('id', sessionId);
  if (error) throw error;
}

export async function deleteSessionExercise(exerciseId: string): Promise<void> {
  // Primero eliminamos las series para evitar errores de llave foránea si no hay CASCADE
  await supabase.from('exercise_sets').delete().eq('session_exercise_id', exerciseId);
  
  const { error } = await supabase
    .from('session_exercises')
    .delete()
    .eq('id', exerciseId);
  if (error) throw error;
}

export async function deleteExerciseSet(setId: string): Promise<void> {
  const { error } = await supabase
    .from('exercise_sets')
    .delete()
    .eq('id', setId);
  if (error) throw error;
}

// ─── Guardar sesión completa desde el store activo ─────────────
// ─── Guardar sesión completa desde el store activo ─────────────
// Llama esta función al finalizar el workout para persistirlo todo de golpe

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: any;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
      }
    }
  }
  throw lastError;
}

export async function persistActiveWorkout(
  userId: string,
  workout: ActiveWorkout,
  durationSecs: number
): Promise<string> {
  const safeDurationSecs = Math.max(1, Math.round(Number.isFinite(durationSecs) ? durationSecs : 60));
  const parsedStart = workout.startedAt ? new Date(workout.startedAt).getTime() : NaN;
  const startedAt = Number.isFinite(parsedStart)
    ? new Date(parsedStart).toISOString()
    : new Date(Date.now() - safeDurationSecs * 1000).toISOString();
  const finishedAt = new Date().toISOString();

  // 1. Crear sesión atómicamente ya marcada como terminada y con duración
  const session = await withRetry(async () => {
    const { data, error } = await supabase
      .from('workout_sessions')
      .insert({
        user_id: userId,
        started_at: startedAt,
        finished_at: finishedAt,
        duration_secs: safeDurationSecs,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  });

  const sessionId = session.id;

  // 2. Filtrar ejercicios que tengan series registradas
  const exercisesWithSets = (workout.exercises ?? [])
    .filter((ex) => ex && Array.isArray(ex.sets))
    .map((ex) => ({ ...ex, sets: ex.sets.filter(Boolean) }))
    .filter((ex) => ex.sets.length > 0);

  if (exercisesWithSets.length === 0) {
    return sessionId;
  }

  // 3. Insertar todos los ejercicios en un solo batch
  const exercisesPayload = exercisesWithSets.map((ex, idx) => ({
    session_id: sessionId,
    user_id: userId,
    exercise_id: ex.exerciseId,
    exercise_name: ex.exerciseName,
    category: ex.category,
    order_index: idx,
  }));

  const dbExercises = await withRetry(async () => {
    const { data, error } = await supabase
      .from('session_exercises')
      .insert(exercisesPayload)
      .select();
    if (error) throw error;
    return data ?? [];
  });

  // 4. Preparar e insertar todas las series en un solo batch
  const allSetsPayload: any[] = [];
  for (const dbEx of dbExercises) {
    const originalEx =
      exercisesWithSets[dbEx.order_index] ??
      exercisesWithSets.find((e) => e.exerciseId === dbEx.exercise_id);

    if (originalEx) {
      for (const set of originalEx.sets) {
        if (!set || set.completed === false) continue;
        allSetsPayload.push({
          session_exercise_id: dbEx.id,
          user_id: userId,
          set_number: set.setNumber,
          reps: originalEx.category === 'Cardio' ? null : (Number.isFinite(Number(set.reps)) ? Number(set.reps) : 0),
          weight_kg: originalEx.category === 'Cardio' ? null : (Number.isFinite(Number(set.weight_kg)) ? Number(set.weight_kg) : 0),
          duration_secs: set.duration_secs ?? null,
          notes: set.notes ?? null,
          rest_secs: Number.isFinite(Number(set.rest_secs)) ? Number(set.rest_secs) : null,
        });
      }
    }
  }

  if (allSetsPayload.length > 0) {
    await withRetry(async () => {
      const { error } = await supabase
        .from('exercise_sets')
        .insert(allSetsPayload);
      if (error) throw error;
    });
  }

  // 5. Guardar copia de seguridad local permanente en el navegador
  try {
    const backupKey = `fittrack-local-backups-${userId}`;
    const raw = localStorage.getItem(backupKey);
    const backups = raw ? JSON.parse(raw) : [];
    backups.unshift({
      sessionId,
      savedAt: new Date().toISOString(),
      workout,
      durationSecs,
    });
    localStorage.setItem(backupKey, JSON.stringify(backups.slice(0, 15)));
  } catch (e) {
    console.warn('Backup write failed', e);
  }

  return sessionId;
}

// ─── Perfil ────────────────────────────────────────────────────

export async function fetchProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function upsertProfile(
  userId: string,
  updates: Partial<Omit<UserProfile, 'id' | 'created_at' | 'updated_at'>>
): Promise<UserProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .upsert({ id: userId, ...updates, updated_at: new Date().toISOString() })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ─── Peso corporal ─────────────────────────────────────────────

export async function upsertBodyWeight(
  userId: string,
  weight_kg: number,
  date: string
): Promise<BodyWeight> {
  const { data, error } = await supabase
    .from('body_weights')
    .upsert({ user_id: userId, weight_kg, date })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchBodyWeightHistory(
  userId: string,
  days = 90
): Promise<BodyWeight[]> {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const { data, error } = await supabase
    .from('body_weights')
    .select('*')
    .eq('user_id', userId)
    .gte('date', since.toISOString().split('T')[0])
    .order('date', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// ─── Personal Records ──────────────────────────────────────────

export async function fetchPersonalRecords(userId: string) {
  const { data, error } = await supabase
    .from('exercise_personal_records')
    .select('*')
    .eq('user_id', userId)
    .order('total_sets_ever', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// ─── Mejor marca anterior de un ejercicio (para comparar en IA) ─

export async function fetchExercisePreviousBest(
  userId: string,
  exerciseId: string,
  beforeSessionId: string
) {
  const { data, error } = await supabase
    .from('exercise_sets')
    .select(`
      reps,
      weight_kg,
      session_exercises!inner (
        exercise_id,
        session_id,
        workout_sessions!inner ( user_id, finished_at )
      )
    `)
    .eq('session_exercises.exercise_id', exerciseId)
    .eq('session_exercises.workout_sessions.user_id', userId)
    .neq('session_exercises.session_id', beforeSessionId)
    .not('session_exercises.workout_sessions.finished_at', 'is', null)
    .order('weight_kg', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data;
}

export async function fetchLastExercisePerformance(
  userId: string,
  exerciseId: string
) {
  const { data, error } = await supabase
    .from('session_exercises')
    .select(`
      id,
      workout_sessions!inner ( started_at ),
      exercise_sets ( set_number, reps, weight_kg, duration_secs, notes, rest_secs )
    `)
    .eq('user_id', userId)
    .eq('exercise_id', exerciseId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}
