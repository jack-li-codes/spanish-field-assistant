export type Scenario = {
  id: string;
  name: string;
  summary: string;
  background: string[];
  people?: string[];
  facts?: { label: string; value: string }[];
  goals?: string[];
  questions?: string[];
  createdAt: number;
  updatedAt: number;
  lastUsedAt?: number;
  archived?: boolean;
};
