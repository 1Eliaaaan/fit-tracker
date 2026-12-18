import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ActiveWorkout, ActiveExercise, ActiveSet, WorkoutPhase } from '../types';
import type { ExerciseInfo } from '../data/exercises';

interface WorkoutStore {
  workout: ActiveWorkout | null;

  // Acciones principales
  startWorkout: () => void;
  finishWorkout: () => void;
  markWorkoutSaved: (sessionId: string) => void;
  cancelWorkout: () => void;

  // Gestión de ejercicios
  addExercise: (exercise: ExerciseInfo) => void;
  finishCurrentExercise: () => void;

  // Gestión de series
  completeSet: (
    reps: number,
    weight_kg: number,
    options?: { duration_secs?: number | null; notes?: string | null; skipRest?: boolean }
  ) => void;
  finishRest: (rest_secs: number) => void;
  editSet: (
    exerciseIndex: number,
    setIndex: number,
    reps: number,
    weight_kg: number,
    rest_secs?: number | null,
    options?: { duration_secs?: number | null; notes?: string | null }
  ) => void;
  deleteSet: (exerciseIndex: number, setIndex: number) => void;
  deleteExercise: (exerciseIndex: number) => void;

  // Navegación de fase
  setPhase: (phase: WorkoutPhase) => void;
  goToExerciseSelection: () => void;

  // Utilidades
  getCurrentExercise: () => ActiveExercise | null;
  getCurrentSet: () => ActiveSet | null;
}

const VALID_PHASES: WorkoutPhase[] = [
  'idle',
  'selecting_exercise',
  'executing_set',
  'resting',
  'exercise_done',
  'finished',
];

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object');
}

export function sanitizeWorkout(raw: unknown): ActiveWorkout | null {
  if (!isRecord(raw)) return null;

  const cleanExercises: ActiveExercise[] = Array.isArray(raw.exercises)
    ? raw.exercises
        .filter(isRecord)
        .map((ex, exIdx) => {
          const cleanSets: ActiveSet[] = Array.isArray(ex.sets)
            ? ex.sets
                .filter(isRecord)
                .map((s, sIdx) => ({
                  setNumber: sIdx + 1,
                  reps: Number.isFinite(Number(s.reps)) ? Number(s.reps) : 0,
                  weight_kg: Number.isFinite(Number(s.weight_kg)) ? Number(s.weight_kg) : 0,
                  duration_secs: typeof s.duration_secs === 'number' ? s.duration_secs : null,
                  notes: typeof s.notes === 'string' ? s.notes : null,
                  rest_secs: Number.isFinite(Number(s.rest_secs)) && s.rest_secs !== null ? Number(s.rest_secs) : null,
                  completed: typeof s.completed === 'boolean' ? s.completed : true,
                }))
            : [];

          return {
            tempId: typeof ex.tempId === 'string' && ex.tempId ? ex.tempId : crypto.randomUUID(),
            dbId: typeof ex.dbId === 'string' ? ex.dbId : undefined,
            exerciseId: typeof ex.exerciseId === 'string' && ex.exerciseId ? ex.exerciseId : 'unknown',
            exerciseName: typeof ex.exerciseName === 'string' && ex.exerciseName ? ex.exerciseName : 'Ejercicio',
            category: typeof ex.category === 'string' && ex.category ? ex.category : 'Otros',
            sets: cleanSets,
            orderIndex: exIdx,
          };
        })
    : [];

  let phase: WorkoutPhase =
    typeof raw.phase === 'string' && VALID_PHASES.includes(raw.phase as WorkoutPhase)
      ? (raw.phase as WorkoutPhase)
      : 'selecting_exercise';
  let currentExerciseIndex =
    typeof raw.currentExerciseIndex === 'number' && Number.isInteger(raw.currentExerciseIndex)
      ? raw.currentExerciseIndex
      : 0;

  if (cleanExercises.length === 0) {
    currentExerciseIndex = 0;
    if (phase === 'executing_set' || phase === 'resting' || phase === 'exercise_done') {
      phase = 'selecting_exercise';
    }
  } else {
    currentExerciseIndex = Math.min(Math.max(0, currentExerciseIndex), cleanExercises.length - 1);
  }

  const currentEx = cleanExercises[currentExerciseIndex];
  let currentSetIndex =
    typeof raw.currentSetIndex === 'number' && Number.isInteger(raw.currentSetIndex)
      ? raw.currentSetIndex
      : 0;
  currentSetIndex = currentEx
    ? Math.min(Math.max(0, currentSetIndex), currentEx.sets.length)
    : 0;

  return {
    sessionId: typeof raw.sessionId === 'string' ? raw.sessionId : null,
    startedAt: raw.startedAt ? (raw.startedAt as Date) : new Date(),
    exercises: cleanExercises,
    currentExerciseIndex,
    currentSetIndex,
    phase,
  };
}

export const useWorkoutStore = create<WorkoutStore>()(
  persist(
    (set, get) => ({
      workout: null,

      startWorkout: () => {
        set({
          workout: {
            sessionId: null,
            startedAt: new Date(),
            exercises: [],
            currentExerciseIndex: 0,
            currentSetIndex: 0,
            phase: 'selecting_exercise',
          },
        });
      },

      finishWorkout: () => {
        set((state) => ({
          workout: state.workout
            ? { ...state.workout, phase: 'finished' }
            : null,
        }));
      },

      markWorkoutSaved: (sessionId: string) => {
        set((state) => ({
          workout: state.workout
            ? { ...state.workout, sessionId, phase: 'finished' }
            : null,
        }));
      },

      cancelWorkout: () => {
        set({ workout: null });
      },

      addExercise: (exercise: ExerciseInfo) => {
        set((state) => {
          if (!state.workout) return state;
          const newExercise: ActiveExercise = {
            tempId: crypto.randomUUID(),
            exerciseId: exercise.id,
            exerciseName: exercise.name,
            category: exercise.category,
            sets: [],
            orderIndex: state.workout.exercises.length,
          };
          const exercises = [...state.workout.exercises, newExercise];
          return {
            workout: {
              ...state.workout,
              exercises,
              currentExerciseIndex: exercises.length - 1,
              currentSetIndex: 0,
              phase: 'executing_set',
            },
          };
        });
      },

      finishCurrentExercise: () => {
        set((state) => {
          if (!state.workout) return state;
          return {
            workout: {
              ...state.workout,
              phase: 'exercise_done',
            },
          };
        });
      },

      completeSet: (
        reps: number,
        weight_kg: number,
        options?: { duration_secs?: number | null; notes?: string | null; skipRest?: boolean }
      ) => {
        set((state) => {
          if (!state.workout) return state;
          const { exercises, currentExerciseIndex, currentSetIndex } = state.workout;
          const exercise = exercises[currentExerciseIndex];
          if (!exercise) return state;

          const newSet: ActiveSet = {
            setNumber: currentSetIndex + 1,
            reps,
            weight_kg,
            duration_secs: options?.duration_secs ?? null,
            notes: options?.notes ?? null,
            rest_secs: null,
            completed: true,
          };

          const updatedSets = (exercise.sets ?? []).filter((s): s is ActiveSet => Boolean(s));
          const safeSetIndex = Math.min(Math.max(0, currentSetIndex), updatedSets.length);
          newSet.setNumber = safeSetIndex + 1;
          updatedSets[safeSetIndex] = newSet;

          const updatedExercises = [...exercises];
          updatedExercises[currentExerciseIndex] = { ...exercise, sets: updatedSets };

          return {
            workout: {
              ...state.workout,
              exercises: updatedExercises,
              currentSetIndex: options?.skipRest ? updatedSets.length : safeSetIndex,
              phase: options?.skipRest ? 'exercise_done' : 'resting',
            },
          };
        });
      },

      finishRest: (rest_secs: number) => {
        set((state) => {
          if (!state.workout) return state;
          const { exercises, currentExerciseIndex, currentSetIndex } = state.workout;
          const exercise = exercises[currentExerciseIndex];
          if (!exercise) return state;

          // Guarda el descanso en la serie actual
          const updatedSets = (exercise.sets ?? []).filter((s): s is ActiveSet => Boolean(s));
          const safeIdx = Math.min(Math.max(0, currentSetIndex), updatedSets.length - 1);
          if (safeIdx >= 0 && updatedSets[safeIdx]) {
            updatedSets[safeIdx] = { ...updatedSets[safeIdx], rest_secs };
          }

          const updatedExercises = [...exercises];
          updatedExercises[currentExerciseIndex] = { ...exercise, sets: updatedSets };

          return {
            workout: {
              ...state.workout,
              exercises: updatedExercises,
              currentSetIndex: updatedSets.length,
              phase: 'executing_set',
            },
          };
        });
      },

      editSet: (
        exerciseIndex: number,
        setIndex: number,
        reps: number,
        weight_kg: number,
        rest_secs?: number | null,
        options?: { duration_secs?: number | null; notes?: string | null }
      ) => {
        set((state) => {
          if (!state.workout) return state;
          const exercises = [...state.workout.exercises];
          const exercise = exercises[exerciseIndex];
          if (!exercise) return state;

          const updatedSets = [...exercise.sets];
          if (updatedSets[setIndex]) {
            updatedSets[setIndex] = {
              ...updatedSets[setIndex],
              reps,
              weight_kg,
              ...(rest_secs !== undefined ? { rest_secs } : {}),
              ...(options?.duration_secs !== undefined ? { duration_secs: options.duration_secs } : {}),
              ...(options?.notes !== undefined ? { notes: options.notes } : {}),
            };
          }
          exercises[exerciseIndex] = { ...exercise, sets: updatedSets };

          return { workout: { ...state.workout, exercises } };
        });
      },

      deleteSet: (exerciseIndex: number, setIndex: number) => {
        set((state) => {
          if (!state.workout) return state;
          const exercises = [...state.workout.exercises];
          const exercise = exercises[exerciseIndex];
          if (!exercise) return state;

          const updatedSets = (exercise.sets ?? [])
            .filter((s, i) => Boolean(s) && i !== setIndex);
          // Re-number sets
          updatedSets.forEach((s, i) => s.setNumber = i + 1);

          exercises[exerciseIndex] = { ...exercise, sets: updatedSets };

          let newCurrentSetIndex = state.workout.currentSetIndex;
          if (exerciseIndex === state.workout.currentExerciseIndex) {
            if (setIndex < newCurrentSetIndex) {
              newCurrentSetIndex = Math.max(0, newCurrentSetIndex - 1);
            }
            newCurrentSetIndex = Math.min(newCurrentSetIndex, updatedSets.length);
          }

          return { workout: { ...state.workout, exercises, currentSetIndex: newCurrentSetIndex } };
        });
      },

      deleteExercise: (exerciseIndex: number) => {
        set((state) => {
          if (!state.workout) return state;
          const exercises = (state.workout.exercises ?? [])
            .filter((ex, i) => Boolean(ex) && i !== exerciseIndex)
            .map((ex, idx) => ({ ...ex, orderIndex: idx }));

          let phase = state.workout.phase;
          let currentExerciseIndex = state.workout.currentExerciseIndex;
          let currentSetIndex = state.workout.currentSetIndex;

          if (exercises.length === 0) {
            phase = 'selecting_exercise';
            currentExerciseIndex = 0;
            currentSetIndex = 0;
          } else {
            if (exerciseIndex < currentExerciseIndex) {
              currentExerciseIndex = Math.max(0, currentExerciseIndex - 1);
            } else if (currentExerciseIndex >= exercises.length) {
              currentExerciseIndex = exercises.length - 1;
            }
            if (exerciseIndex === state.workout.currentExerciseIndex) {
              if (phase === 'executing_set' || phase === 'resting') {
                phase = 'selecting_exercise';
              }
              currentSetIndex = exercises[currentExerciseIndex]?.sets?.length ?? 0;
            } else {
              const curSetsLen = exercises[currentExerciseIndex]?.sets?.length ?? 0;
              currentSetIndex = Math.min(currentSetIndex, curSetsLen);
            }
          }

          return {
            workout: {
              ...state.workout,
              exercises,
              phase,
              currentExerciseIndex,
              currentSetIndex,
            },
          };
        });
      },


      setPhase: (phase: WorkoutPhase) => {
        set((state) => ({
          workout: state.workout ? { ...state.workout, phase } : null,
        }));
      },

      goToExerciseSelection: () => {
        set((state) => ({
          workout: state.workout
            ? { ...state.workout, phase: 'selecting_exercise' }
            : null,
        }));
      },

      getCurrentExercise: () => {
        const { workout } = get();
        if (!workout) return null;
        return workout.exercises[workout.currentExerciseIndex] ?? null;
      },

      getCurrentSet: () => {
        const { workout } = get();
        if (!workout) return null;
        const ex = workout.exercises[workout.currentExerciseIndex];
        if (!ex) return null;
        return ex.sets[workout.currentSetIndex] ?? null;
      },
    }),
    {
      name: 'fittrack-active-workout',
      // Solo persistimos el workout activo (por si el usuario cierra accidentalmente)
      partialize: (state) => ({ workout: state.workout }),
      onRehydrateStorage: () => (state) => {
        if (state && state.workout) {
          state.workout = sanitizeWorkout(state.workout);
        }
      },
    }
  )
);
