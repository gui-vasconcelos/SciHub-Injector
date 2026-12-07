type Message = { type: 'check-pdf' | 'download-pdf'; doi: string; useSession?: boolean };
type Reply = (value: unknown) => void;

declare const chrome: {
  runtime: {
    lastError?: { message: string };
    sendMessage(message: Message, reply: Reply): void;
    onMessage: {
      addListener(listener: (message: Message, sender: unknown, reply: Reply) => true | undefined): void;
    };
  };
  downloads: {
    download(options: { url: string }, callback: (id?: number) => void): void;
  };
};

export const browserApi = chrome;
