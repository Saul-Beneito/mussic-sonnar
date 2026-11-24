// Cálculo en marcha que va enseñando lo que ya tiene. Quien pregunta puede esperar a la siguiente novedad.

export class Job<Draft, Result> {
  version = 0;
  done = false;
  readonly promise: Promise<Result>;
  private waiters: (() => void)[] = [];

  constructor(
    readonly id: string,
    public partial: Draft,
    run: (job: Job<Draft, Result>) => Promise<Result>,
  ) {
    // Empieza en la siguiente vuelta, con el trabajo ya creado y apuntado
    this.promise = Promise.resolve()
      .then(() => run(this))
      .finally(() => {
        this.done = true;
        this.wake();
      });
    // Si nadie está esperando, un fallo no debe tumbar el servidor
    this.promise.catch(() => undefined);
  }

  publish(patch: Partial<Draft>): void {
    this.partial = { ...this.partial, ...patch };
    this.version++;
    this.wake();
  }

  // Espera a que haya algo más nuevo que `since` (o a que termine), como mucho `ms`
  async next(since: number, ms: number): Promise<void> {
    if (this.done || this.version > since || ms <= 0) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([new Promise<void>((r) => this.waiters.push(r)), new Promise<void>((r) => (timer = setTimeout(r, ms)))]);
    clearTimeout(timer);
  }

  private wake(): void {
    const list = this.waiters;
    this.waiters = [];
    list.forEach((w) => w());
  }
}
