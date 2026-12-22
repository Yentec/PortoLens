import { type AddressInfo, createServer, type Socket } from 'node:net';

export interface SilentPostgres {
  readonly url: string;
  /** Number of connections received since the start. */
  connections(): number;
  close(): Promise<void>;
}

/** PostgreSQL messages AuthenticationOk and ReadyForQuery: the client may send its queries. */
const LOGIN_ACCEPTED = Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0, 0x5a, 0, 0, 0, 5, 0x49]);

/**
 * A server that accepts connections but never answers: neither the login (`login: 'silent'`) nor,
 * once logged in, the queries (`login: 'accepted'`). That is what a frozen server or a cut network
 * looks like, as opposed to a refused connection.
 */
export async function startSilentPostgres(options: {
  login: 'silent' | 'accepted';
}): Promise<SilentPostgres> {
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    // The client may reset the connection when it gives up.
    socket.on('error', () => undefined);
    socket.once('data', () => {
      if (options.login === 'accepted') {
        socket.write(LOGIN_ACCEPTED);
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `postgresql://nobody@127.0.0.1:${port}/none`,
    connections: () => sockets.length,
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
