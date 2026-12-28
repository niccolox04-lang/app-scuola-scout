export type Profile = {
  id: string;
  nome: string;
  cognome: string;
  sezione: string | null;
  ruolo: "studente" | "docente" | "admin";
};

export type Material = {
  id: string;
  owner_id: string;
  titolo: string;
  descrizione: string;
  materia: string;
  tag: string[];
  visibilita: "classe" | "istituto";
  sezione: string | null;
  file_path: string;
  file_nome: string;
  mime: string;
  dimensione: number;
  versione: number;
  download_count: number;
  nascosto: boolean;
  in_evidenza: boolean;
  created_at: string;
  updated_at: string;
  voto_medio: number;
  voti_count: number;
  commenti_count: number;
};

export type Comment = { id: string; user_id: string; body: string; created_at: string };

export type Version = {
  id: string;
  versione: number;
  file_path: string;
  file_nome: string;
  dimensione: number;
  created_at: string;
};
