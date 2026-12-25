/** Keeps lookups apart, as VIES refuses too many at once. */
const pauseMs = 500;
/** How often a seller is asked again after a temporary failure, until the page is reloaded. */
const maxRetries = 5;

/**
 * Fills in the name of sellers, in every element marked with their tax number.
 */
export class SellerNames {
  private names: Record<string, string> = Object.create(null);
  /** Sellers already queued or looked up, which are not to be queued again. */
  private asked: Record<string, boolean> = Object.create(null);
  private retries: Record<string, number> = Object.create(null);
  private waiting: string[] = [];
  private busy = false;

  constructor(private url: string) { }

  /** Shows the names already known for the marked elements, and looks up the others, one at a time. */
  fill(root: ParentNode) {
    const elements = Array.prototype.slice.call(root.querySelectorAll('[data-seller]')) as HTMLElement[];
    elements.forEach(element => {
      const nif = element.getAttribute('data-seller')!;
      if (element.textContent) {
        this.names[nif] = element.textContent;
      } else if (this.names[nif]) {
        element.textContent = this.names[nif];
      } else if (!this.asked[nif]) {
        this.asked[nif] = true;
        this.waiting.push(nif);
      }
    });
    this.run();
  }

  /** Looks up the most recently shown invoice's seller before any other. */
  prioritise(nif: string) {
    const queued = this.waiting.indexOf(nif) >= 0;
    if (this.names[nif] || (this.asked[nif] && !queued)) {
      return;
    }
    this.asked[nif] = true;
    this.waiting = [nif].concat(this.waiting.filter(other => other !== nif));
    this.run();
  }

  private async run() {
    if (this.busy) {
      return;
    }
    this.busy = true;
    let nif: string | undefined;
    while ((nif = this.waiting.shift())) {
      await this.lookUp(nif);
      await new Promise(resolve => setTimeout(resolve, pauseMs));
    }
    this.busy = false;
  }

  private async lookUp(nif: string) {
    try {
      const response = await fetch(`${this.url}?nif=${encodeURIComponent(nif)}`, { credentials: 'same-origin' });
      if (!response.ok) {
        return;
      }
      const { name, retryAfter } = await response.json();
      if (typeof name === 'string') {
        this.names[nif] = name;
        Array.prototype.forEach.call(document.querySelectorAll('[data-seller]'), (element: HTMLElement) => {
          if (element.getAttribute('data-seller') === nif) {
            element.textContent = name;
          }
        });
      } else if (typeof retryAfter === 'number') {
        this.retryLater(nif, retryAfter);
      }
    } catch (error) {
      // The name is a convenience: the tax number remains on screen without it.
      console.warn(error);
    }
  }

  private retryLater(nif: string, seconds: number) {
    this.retries[nif] = (this.retries[nif] || 0) + 1;
    if (this.retries[nif] <= maxRetries) {
      // A second later than asked, so that the server no longer answers from its cache.
      setTimeout(() => {
        this.waiting.push(nif);
        this.run();
      }, (seconds + 1) * 1000);
    }
  }
}
