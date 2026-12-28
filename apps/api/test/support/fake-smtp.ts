import { type AddressInfo, createServer, type Socket } from 'node:net';

export interface FakeSmtp {
  readonly port: number;
  /** Commands received, in order, without the content of the messages. */
  readonly commands: string[];
  /** Messages received, as they were sent. */
  readonly messages: string[];
  /** The first two bytes received: `16 03` when the client starts with TLS. */
  firstBytes(): number[];
  /** Lets the server accept the messages it holds (`holdMessages`). */
  release(): void;
  close(): Promise<void>;
}

/**
 * An SMTP server that speaks just enough of the protocol, without TLS.
 *
 * - `silent`: accepts the connection and says nothing;
 * - `refuse`: answers 550 to the recipient and repeats the address, as real servers do;
 * - `holdMessages`: accepts a message only once `release()` is called.
 */
export async function startFakeSmtp(
  options: { silent?: boolean; refuse?: boolean; holdMessages?: boolean } = {},
): Promise<FakeSmtp> {
  const sockets: Socket[] = [];
  const commands: string[] = [];
  const messages: string[] = [];
  const held: (() => void)[] = [];
  let firstBytes: number[] = [];

  const server = createServer((socket) => {
    sockets.push(socket);
    // The client may reset the connection when it gives up.
    socket.on('error', () => undefined);
    socket.once('data', (chunk: Buffer) => {
      firstBytes = [...chunk.subarray(0, 2)];
    });
    if (options.silent) {
      return;
    }
    const answer = (line: string) => socket.write(`${line}\r\n`);
    const accept = () => answer('250 OK');
    let received = '';
    let content: string[] | undefined;

    const readLine = (line: string) => {
      if (content) {
        if (line !== '.') {
          content.push(line);
          return;
        }
        messages.push(content.join('\r\n'));
        content = undefined;
        if (options.holdMessages) {
          held.push(accept);
        } else {
          accept();
        }
        return;
      }
      commands.push(line);
      if (line.startsWith('EHLO')) {
        answer('250-fake');
        answer('250 AUTH PLAIN');
      } else if (line.startsWith('AUTH')) {
        answer('235 OK');
      } else if (line.startsWith('RCPT') && options.refuse) {
        answer(`550 5.1.1 ${line.slice('RCPT TO:'.length)} unknown`);
      } else if (line === 'DATA') {
        content = [];
        answer('354 Go on');
      } else if (line === 'QUIT') {
        socket.end('221 Bye\r\n');
      } else if (/^(MAIL|RCPT)/.test(line)) {
        accept();
      } else {
        // STARTTLS among others: this server does not have it.
        answer('502 5.5.1 Unknown command');
      }
    };

    answer('220 fake ESMTP');
    socket.on('data', (chunk) => {
      const lines = (received + chunk.toString()).split('\r\n');
      received = lines.pop() ?? '';
      lines.forEach(readLine);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    port: (server.address() as AddressInfo).port,
    commands,
    messages,
    firstBytes: () => firstBytes,
    release: () => {
      held.splice(0).forEach((accept) => {
        accept();
      });
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) {
          socket.destroy();
        }
        server.close(() => {
          resolve();
        });
      }),
  };
}
