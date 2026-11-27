import { LineBreakTransformer } from '../ACTUD/LineBreakTransformer';
import type { SerialDebugLog } from '../debug/SerialDebugLog';

const baudRate = 9600;

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

type Session = {
  port: SerialPort,
  reader: ReadableStreamDefaultReader<string>,
  pipeClosed: Promise<unknown>
};

type Handlers = {
  onState: (state: ConnectionState) => void,
  onLine: (line: string) => void,
  onBattery: (percent: number) => void,
  onProblem: (message: string) => void
};

/**
 * Owns the serial port: opens it, reads lines from it and makes sure it can be opened again afterwards.
 */
export class SerialConnection {
  private session: Session | null = null;

  constructor(private log: SerialDebugLog, private handlers: Handlers) { }

  isUsing(port: unknown): boolean {
    return this.session?.port === port;
  }

  /** Asks the user for a port and reads from it until the connection ends. */
  async connect() {
    // Drop any previous connection first, otherwise the port stays locked.
    await this.disconnect();
    this.handlers.onState('connecting');

    let port: SerialPort;
    try {
      port = await navigator.serial.requestPort();
    } catch (error) {
      // The user dismissed the port picker.
      console.info(error);
      this.log.event(`No port selected (${error.name}: ${error.message})`);
      this.handlers.onState('disconnected');
      return;
    }

    try {
      await port.open({ baudRate });
    } catch (error) {
      console.error(error);
      this.log.event(`Could not open port (${error.name}: ${error.message})`);
      await port.close().catch(() => { });
      this.handlers.onState('disconnected');
      this.handlers.onProblem(`Could not open the selected serial port (${error.name}: ${error.message}). Maybe it is already in use by another tab or program, or the device is in keyboard (HID) mode.`);
      return;
    }

    try {
      this.log.resetDecoder();
      this.log.event(`Port opened at ${baudRate} baud`);

      // Logs the raw bytes, before they are decoded and split into lines.
      const log = this.log;
      const debugTap = new TransformStream<Uint8Array, BufferSource>({
        transform(chunk, controller) {
          log.received(chunk);
          // Serial chunks are never backed by shared memory, which the type cannot express.
          controller.enqueue(chunk as BufferSource);
        }
      });
      const textDecoder = new TextDecoderStream();
      const pipeClosed = Promise.all([
        port.readable.pipeTo(debugTap.writable).catch(() => { }),
        debugTap.readable.pipeTo(textDecoder.writable).catch(() => { })
      ]);
      const lines = new LineBreakTransformer(percent => this.handlers.onBattery(percent));
      const reader = textDecoder.readable.pipeThrough(new TransformStream(lines)).getReader();
      this.session = { port, reader, pipeClosed };
      this.handlers.onState('connected');

      // Listen to data coming from the serial device.
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        // Blank lines carry no code, for instance the one flushed when the port closes.
        if (value.trim()) {
          this.handlers.onLine(value);
        }
      }
    } catch (error) {
      // Typically thrown when the device is unplugged or powers off mid-read.
      console.error(error);
      this.log.event(`Read failed (${error.name}: ${error.message})`);
      this.handlers.onProblem(`The connection was lost (${error.name}: ${error.message}).`);
    } finally {
      await this.disconnect();
    }
  }

  /** Cancels the reader, waits for the streams to unwind and closes the port. */
  async disconnect() {
    const session = this.session;
    if (!session) {
      return;
    }
    this.session = null;

    await session.reader.cancel().catch(() => { });
    await session.pipeClosed;
    await session.port.close()
      .then(() => this.log.event("Port closed"))
      .catch(error => {
        console.warn(error);
        this.log.event(`Could not close port (${error.name}: ${error.message})`);
      });
    this.handlers.onState('disconnected');
  }
}
