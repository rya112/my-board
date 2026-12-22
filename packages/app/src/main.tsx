import { Capacitor } from '@capacitor/core';
import { dayInTimeZone } from '@my-board/core';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { App } from './App.tsx';
import { CalendarScreen } from './CalendarScreen.tsx';
import { deviceCalendar, eventsForReminders, readTodayCalendar, type TodayCalendar } from './calendar.ts';
import { deviceGoogleTasks, refreshTasks } from './google.ts';
import { RemindersScreen } from './RemindersScreen.tsx';
import * as device from './reminders/device.ts';
import { buildPlan, coalesce, reschedule } from './reminders/schedule.ts';
import { createStorage } from './storage.ts';
import { TasksScreen } from './TasksScreen.tsx';
import './styles.css';

const isNative = Capacitor.isNativePlatform();
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Today in the device's own time zone. */
const today = () => dayInTimeZone(new Date(), timeZone());

const storage = createStorage(localStorage);
const calendar = deviceCalendar(today);
const google = deviceGoogleTasks(today);
const events = (day: string) => eventsForReminders(calendar, storage.calendarSettings(), day);
const getPlan = () => buildPlan(storage, events, today(), new Date(), timeZone());

const notificationPermission = isNative ? { check: device.notificationPermission, request: device.requestNotificationPermission } : null;
const notifications = { permission: device.notificationPermission, schedule: device.scheduleOnDevice };
/** Redoes the reminders with what is stored; in the browser, nothing to do. */
const redoReminders = coalesce(
  async () => {
    if (isNative) await reschedule(storage, notifications, events, today(), new Date(), timeZone());
  },
  (e) => console.error('Could not schedule the reminders', e),
);

function Root() {
  const [route, setRoute] = useState(location.hash);
  const [day, setDay] = useState(today);
  const [todayCalendar, setTodayCalendar] = useState<TodayCalendar | null>(null);
  const [tasks, setTasks] = useState(() => storage.tasks());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /** Shows what is stored and the device's calendar, and redoes the reminders. No network. */
  async function show() {
    const currentDay = today();
    setDay(currentDay);
    setTasks(storage.tasks());
    void redoReminders();
    setTodayCalendar(await readTodayCalendar(calendar, storage.calendarSettings(), currentDay, timeZone()));
  }

  // One read at a time: opening, coming back to the app and "Atualizar" may coincide.
  const [refresh] = useState(() =>
    coalesce(async () => {
      setLoading(true);
      try {
        await show();
        const failure = await refreshTasks(storage, google);
        setError(failure?.message ?? null);
        await show();
      } finally {
        setLoading(false);
      }
    }),
  );

  useEffect(() => {
    const onRouteChange = () => setRoute(location.hash);
    // The calendar and the tasks change outside the app: read again when coming back to it.
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    addEventListener('hashchange', onRouteChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    void refresh();
    return () => {
      removeEventListener('hashchange', onRouteChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  /** A settings screen changed something. */
  const onChange = () => {
    setError(null);
    void show();
  };

  if (route === '#calendar') return <CalendarScreen storage={storage} calendar={calendar} onChange={onChange} />;
  if (route === '#tasks') return <TasksScreen storage={storage} google={google} onChange={onChange} />;
  if (route === '#reminders') {
    return (
      <RemindersScreen
        storage={storage}
        notificationPermission={notificationPermission}
        today={day}
        getPlan={getPlan}
        onChange={onChange}
      />
    );
  }
  return <App day={day} calendar={todayCalendar} tasks={tasks} error={error} loading={loading} onRefresh={() => void refresh()} />;
}

const root = document.getElementById('app');
if (root) render(<Root />, root);
