export type Img = { image_id: string; artwork_type?: number };

export interface Game {
  id: number;
  name: string;
  slug: string;
  cover?: Img;
  first_release_date?: number;
  total_rating?: number;
  total_rating_count?: number;
  aggregated_rating?: number;
  aggregated_rating_count?: number;
  rating?: number;
  rating_count?: number;
  summary?: string;
  storyline?: string;
  genres?: { id: number; name: string }[];
  themes?: { id: number; name: string }[];
  game_modes?: { id: number; name: string }[];
  player_perspectives?: { id: number; name: string }[];
  platforms?: { id: number; name: string; abbreviation?: string }[];
  involved_companies?: { id: number; developer: boolean; publisher: boolean; company: { id: number; name: string } }[];
  screenshots?: Img[];
  artworks?: Img[];
  videos?: { video_id: string; name?: string }[];
  similar_games?: Game[];
  franchises?: { id: number; name: string }[];
  collections?: { id: number; name: string }[];
  parent_game?: { id: number; name: string; slug: string };
  alternative_names?: { name: string }[];
  version_parent?: number;
}

// Snapshot row stored in our database.
export interface GameRow { id: number; slug: string; name: string; cover_id: string | null; year: number | null }

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  avatar_url: string | null;
  steam_id?: string | null;
  favorites: number[];
  onboarded: boolean;
  created_at: string;
}
export type MiniProfile = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'>;

export type Status = 'played' | 'playing' | 'backlog' | 'dropped';
export interface Entry { user_id: string; game_id: number; status: Status | null; liked: boolean; rating: number | null; updated_at: string; game?: GameRow }

export interface Log {
  id: string;
  user_id: string;
  game_id: number;
  played_on: string | null;
  rating: number | null;
  liked: boolean;
  review: string | null;
  spoilers: boolean;
  replay: boolean;
  platform: string | null;
  like_count: number;
  comment_count: number;
  created_at: string;
  updated_at: string;
  profile?: MiniProfile;
  game?: GameRow;
}

export interface Comment { id: string; log_id: string; user_id: string; body: string; created_at: string; profile?: MiniProfile }

export interface List {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  ranked: boolean;
  is_public: boolean;
  like_count: number;
  item_count: number;
  created_at: string;
  updated_at: string;
  profile?: MiniProfile;
  items?: { game_id: number; position: number; note: string | null; game?: GameRow }[];
}

export interface GameStats { played: number; playing: number; backlog: number; likes: number; ratings: number; avg: number | null; logs?: number; reviews?: number; lists: number; hist: number[] }
export interface ProfileStats { games: number; this_year: number; backlog: number; reviews: number; lists: number; likes: number; following: number; followers: number; hist: number[] }
