import React from 'react';
import { AlertTriangle, RefreshCw, Home, Wrench } from 'lucide-react';
import { sanitizeWorkout } from '../stores/workoutStore';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App ErrorBoundary caught error:', error, info);
  }

  private repairLocalWorkout = (targetPhase: 'selecting_exercise' | 'finished') => {
    try {
      const raw = localStorage.getItem('fittrack-active-workout');
      if (raw) {
        const parsed = JSON.parse(raw);
        const repaired = sanitizeWorkout(parsed?.state?.workout);
        if (repaired) {
          repaired.phase = repaired.exercises.length > 0 ? targetPhase : 'selecting_exercise';
          parsed.state.workout = repaired;
          localStorage.setItem('fittrack-active-workout', JSON.stringify(parsed));
        }
      }
    } catch (e) {
      console.error('Failed to repair local workout:', e);
    }

    this.setState({ hasError: false, error: null });
    window.location.href = targetPhase === 'finished' ? '/workout/summary' : '/workout/active';
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/dashboard';
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const hasLocalWorkout = Boolean(localStorage.getItem('fittrack-active-workout'));

    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-5 text-center shadow-2xl">
          <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto">
            <AlertTriangle className="w-8 h-8" />
          </div>

          <div>
            <h1 className="text-xl font-black uppercase tracking-tight text-white">
              Ocurrió un error inesperado
            </h1>
            <p className="text-xs text-zinc-400 font-mono mt-2 leading-relaxed">
              Protegimos la app para evitar que la pantalla quede en negro. Tus datos en el teléfono están a salvo.
            </p>
          </div>

          {this.state.error?.message && (
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-left overflow-auto max-h-28">
              <p className="text-[11px] font-mono text-red-400 break-words">
                {this.state.error.message}
              </p>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {hasLocalWorkout && (
              <>
                <button
                  onClick={() => this.repairLocalWorkout('finished')}
                  className="w-full bg-lime-400 hover:bg-lime-300 text-zinc-950 font-black py-3.5 rounded-xl uppercase text-xs tracking-wider flex items-center justify-center gap-2 transition-all"
                >
                  <Wrench className="w-4 h-4" />
                  Reparar y Guardar Sesión
                </button>
                <button
                  onClick={() => this.repairLocalWorkout('selecting_exercise')}
                  className="w-full bg-zinc-800 hover:bg-zinc-700 text-white font-bold py-3 rounded-xl uppercase text-xs tracking-wider flex items-center justify-center gap-2 transition-all"
                >
                  <RefreshCw className="w-4 h-4 text-lime-400" />
                  Continuar Entrenando
                </button>
              </>
            )}

            <button
              onClick={this.handleGoHome}
              className="w-full bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-bold py-3 rounded-xl uppercase text-xs tracking-wider flex items-center justify-center gap-2 transition-all"
            >
              <Home className="w-4 h-4" />
              Volver al Inicio
            </button>
          </div>
        </div>
      </div>
    );
  }
}
