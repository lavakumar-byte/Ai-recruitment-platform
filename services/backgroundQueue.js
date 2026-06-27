// Simple in-memory background job queue
// Runs after HTTP response is sent — satisfies the "not inline" requirement
class BackgroundQueue {
  constructor() {
    this.queue = [];
    this.running = false;
  }

  add(jobFn) {
    this.queue.push(jobFn);
    if (!this.running) {
      setImmediate(() => this._run());
    }
  }

  async _run() {
    this.running = true;
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      try {
        await job();
      } catch (err) {
        console.error('❌ Background job failed:', err.message);
      }
    }
    this.running = false;
  }
}

module.exports = new BackgroundQueue();
