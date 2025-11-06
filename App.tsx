import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Header } from './components/Header';
import { ChatInterface } from './components/ChatInterface';
import { ScheduleView } from './components/ScheduleView';
import { ProgressTracker } from './components/ProgressTracker';
import { CameraCapture } from './components/CameraCapture';
import { FocusView } from './components/FocusView';
import { generateSchedule } from './services/geminiService';
import { scheduleNotificationsForTasks, clearScheduledNotifications } from './services/notificationService';
import type { Message, ScheduledTask, WeeklyProgress } from './types';
import { IaidCloudIcon, CalendarIcon, ChartIcon, CameraIcon, ClockIcon } from './components/Icons';

const defaultWeeklyProgress: WeeklyProgress[] = [
  { day: 'Mon', completed: 0, total: 0 },
  { day: 'Tue', completed: 0, total: 0 },
  { day: 'Wed', completed: 0, total: 0 },
  { day: 'Thu', completed: 0, total: 0 },
  { day: 'Fri', completed: 0, total: 0 },
  { day: 'Sat', completed: 0, total: 0 },
  { day: 'Sun', completed: 0, total: 0 },
];

const defaultMessages: Message[] = [
    { role: 'model', text: "Hi there! I'm Iaid, your friendly cloud assistant. What's your plan for today? ✨" }
];

const LOCAL_STORAGE_KEY = 'iaid-app-data';

const loadStateFromLocalStorage = () => {
  try {
    const serializedState = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (serializedState === null) {
      return undefined;
    }
    return JSON.parse(serializedState);
  } catch (e) {
    console.warn("Could not load state from local storage", e);
    return undefined;
  }
};


const App: React.FC = () => {
  const [view, setView] = useState<'chat' | 'schedule' | 'progress' | 'camera' | 'focus'>('chat');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Load state from local storage or use defaults
  const [messages, setMessages] = useState<Message[]>(() => loadStateFromLocalStorage()?.messages || defaultMessages);
  const [schedule, setSchedule] = useState<ScheduledTask[]>(() => loadStateFromLocalStorage()?.schedule || []);
  const [weeklyProgress, setWeeklyProgress] = useState<WeeklyProgress[]>(() => loadStateFromLocalStorage()?.weeklyProgress || defaultWeeklyProgress);
  const [achievements, setAchievements] = useState<string[]>(() => loadStateFromLocalStorage()?.achievements || []);
  
  // Notification state
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default');
  const notificationTimersRef = useRef<number[]>([]);

  // Effect to save state to localStorage whenever it changes
  useEffect(() => {
    const appState = {
      messages,
      schedule,
      weeklyProgress,
      achievements,
    };
    try {
      const serializedState = JSON.stringify(appState);
      localStorage.setItem(LOCAL_STORAGE_KEY, serializedState);
    } catch (e) {
      console.warn("Could not save state to local storage", e);
    }
  }, [messages, schedule, weeklyProgress, achievements]);


  // Check for notification permission on initial load
  useEffect(() => {
    if ('permissions' in navigator) {
      navigator.permissions.query({ name: 'notifications' }).then((permissionStatus) => {
        setNotificationPermission(permissionStatus.state);
        permissionStatus.onchange = () => {
          setNotificationPermission(permissionStatus.state);
        };
      });
    } else if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  // Effect to automatically manage notification scheduling
  useEffect(() => {
    clearScheduledNotifications(notificationTimersRef.current);

    if (notificationPermission === 'granted' && schedule.length > 0) {
      const newTimers = scheduleNotificationsForTasks(schedule);
      notificationTimersRef.current = newTimers;
    } else {
      notificationTimersRef.current = [];
    }

    return () => {
      clearScheduledNotifications(notificationTimersRef.current);
    };
  }, [schedule, notificationPermission]);


  // Update weekly progress when schedule changes
  useEffect(() => {
    const today = new Date().toLocaleString('en-us', { weekday: 'short' });
    const todayProgress = weeklyProgress.find(p => p.day === today);

    if (todayProgress) {
        const completed = schedule.filter(t => t.completed).length;
        const total = schedule.length;
        if (todayProgress.completed !== completed || todayProgress.total !== total) {
            const newWeeklyProgress = weeklyProgress.map(p => p.day === today ? { ...p, completed, total } : p);
            setWeeklyProgress(newWeeklyProgress);
        }
    }
  }, [schedule, weeklyProgress]);

  const handleSendMessage = useCallback(async (userInput: string) => {
    if (!userInput.trim()) return;

    const newMessages: Message[] = [...messages, { role: 'user', text: userInput }];
    setMessages(newMessages);
    setIsLoading(true);

    try {
      const { chatResponse, schedule: newScheduleData } = await generateSchedule(newMessages);
      const updatedMessages: Message[] = [...newMessages, { role: 'model', text: chatResponse }];
      const newSchedule = newScheduleData.map((task, index) => ({ 
        ...task, 
        id: `${Date.now()}-${index}`, 
        completed: false 
      }));

      setMessages(updatedMessages);
      setSchedule(newSchedule);

      const today = new Date().toLocaleString('en-us', { weekday: 'short' });
      const currentProgress = weeklyProgress.length > 0 ? weeklyProgress : defaultWeeklyProgress;
      const newWeeklyProgress = currentProgress.map(p => p.day === today ? { ...p, completed: 0, total: newSchedule.length } : p);
      setWeeklyProgress(newWeeklyProgress);
      
      if (newSchedule.length > 0) {
        setView('schedule');
      }
    } catch (error) {
      console.error('Error generating schedule:', error);
      const errorMessages: Message[] = [...newMessages, { role: 'system', text: 'Oops! I had a little trouble thinking. Could you try again?' }];
      setMessages(errorMessages);
    } finally {
      setIsLoading(false);
    }
  }, [messages, weeklyProgress]);

  const handleToggleTask = (id: string) => {
    const newSchedule = schedule.map((task) => task.id === id ? { ...task, completed: !task.completed } : task);
    setSchedule(newSchedule);
  };

  const handleAddTask = (newTask: Omit<ScheduledTask, 'id' | 'completed'>) => {
    const taskToAdd: ScheduledTask = {
      ...newTask,
      id: `${Date.now()}`,
      completed: false,
    };
    const updatedSchedule = [...schedule, taskToAdd].sort((a, b) => a.time.localeCompare(b.time));
    setSchedule(updatedSchedule);
  };

  const handleUpdateTask = (updatedTask: ScheduledTask) => {
    const updatedSchedule = schedule
      .map((task) => (task.id === updatedTask.id ? updatedTask : task))
      .sort((a, b) => a.time.localeCompare(b.time));
    setSchedule(updatedSchedule);
  };

  const handleDeleteTask = (id: string) => {
    const isConfirmed = window.confirm("Are you sure you want to delete this task?");
    if (isConfirmed) {
      setSchedule(schedule.filter((task) => task.id !== id));
    }
  };


  const handleCapture = (imageSrc: string) => {
    const newAchievements = [...achievements, imageSrc];
    setAchievements(newAchievements);
    setView('progress');
  };

  const handleClearProgress = () => {
    const isConfirmed = window.confirm(
      "Are you sure you want to clear all your progress? This will reset your weekly chart, schedule, chat history, and delete all achievement photos. This action cannot be undone."
    );

    if (isConfirmed) {
      setMessages(defaultMessages);
      setSchedule([]);
      setWeeklyProgress(defaultWeeklyProgress);
      setAchievements([]);
    }
  };
  
  const handleRequestNotificationPermission = useCallback(async () => {
    if (!('Notification' in window)) {
      alert("This browser does not support desktop notifications.");
      return;
    }
    const permission = await Notification.requestPermission();
    // State will be updated automatically by the 'onchange' listener set in useEffect
    if (!('permissions' in navigator)) {
        setNotificationPermission(permission);
    }
  }, []);

  const renderView = () => {
    switch (view) {
      case 'schedule':
        return <ScheduleView 
                  schedule={schedule} 
                  onToggleTask={handleToggleTask}
                  onAddTask={handleAddTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  notificationPermission={notificationPermission}
                  onRequestNotificationPermission={handleRequestNotificationPermission} 
                />;
      case 'progress':
        return <ProgressTracker 
                  weeklyProgress={weeklyProgress} 
                  achievements={achievements} 
                  onClearProgress={handleClearProgress}
                  onCapture={handleCapture}
                />;
      case 'camera':
        return <CameraCapture onCapture={handleCapture} onCancel={() => setView('progress')} />;
      case 'focus':
        return <FocusView schedule={schedule} />;
      case 'chat':
      default:
        return <ChatInterface messages={messages} onSendMessage={handleSendMessage} isLoading={isLoading} />;
    }
  };

  return (
    <div className="bg-orange-50 min-h-screen flex flex-col font-sans text-gray-800">
      <Header />
      <main className="flex-grow container mx-auto p-4 flex flex-col max-w-2xl">
        {view === 'chat' && (
          <div className="flex justify-center items-center my-4">
             <IaidCloudIcon className="w-24 h-24 text-red-400" />
          </div>
        )}
        {renderView()}
      </main>
      <footer className="sticky bottom-0 bg-white/80 backdrop-blur-sm shadow-t-lg border-t border-orange-200">
        <nav className="container mx-auto max-w-2xl flex justify-around items-center h-16">
          <button onClick={() => setView('chat')} className={`flex flex-col items-center justify-center p-2 rounded-lg transition-colors ${view === 'chat' ? 'text-red-500' : 'text-gray-400 hover:text-red-400'}`}>
            <IaidCloudIcon className="w-7 h-7" />
            <span className="text-xs font-medium">Chat</span>
          </button>
          <button onClick={() => setView('schedule')} disabled={schedule.length === 0} className={`flex flex-col items-center justify-center p-2 rounded-lg transition-colors ${view === 'schedule' ? 'text-red-500' : 'text-gray-400'} ${schedule.length === 0 ? 'opacity-50 cursor-not-allowed' : 'hover:text-red-400'}`}>
            <CalendarIcon className="w-7 h-7" />
            <span className="text-xs font-medium">Schedule</span>
          </button>
          <button onClick={() => setView('focus')} className={`flex flex-col items-center justify-center p-2 rounded-lg transition-colors ${view === 'focus' ? 'text-red-500' : 'text-gray-400 hover:text-red-400'}`}>
            <ClockIcon className="w-7 h-7" />
            <span className="text-xs font-medium">Focus</span>
          </button>
          <button onClick={() => setView('progress')} className={`flex flex-col items-center justify-center p-2 rounded-lg transition-colors ${view === 'progress' ? 'text-red-500' : 'text-gray-400 hover:text-red-400'}`}>
            <ChartIcon className="w-7 h-7" />
            <span className="text-xs font-medium">Progress</span>
          </button>
          <button onClick={() => setView('camera')} className={`flex flex-col items-center justify-center p-2 rounded-lg transition-colors ${view === 'camera' ? 'text-red-500' : 'text-gray-400 hover:text-red-400'}`}>
            <CameraIcon className="w-7 h-7" />
            <span className="text-xs font-medium">Capture</span>
          </button>
        </nav>
      </footer>
    </div>
  );
};

export default App;