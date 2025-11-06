
export interface Message {
  role: 'user' | 'model' | 'system';
  text: string;
}

export interface ScheduledTask {
  id: string;
  time: string;
  task: string;
  category: 'Focus' | 'Health' | 'Personal' | 'Fun' | 'Routine';
  completed: boolean;
}

export interface WeeklyProgress {
  day: string;
  completed: number;
  total: number;
}