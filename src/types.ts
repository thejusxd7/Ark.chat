export interface Message {
  id: string;
  text: string;
  sender: "you" | "stranger" | "system";
  timestamp: number;
}

export type ChatStatus = "idle" | "waiting" | "matched" | "disconnected";
