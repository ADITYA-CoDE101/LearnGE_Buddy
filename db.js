import GLib from 'gi://GLib';

// ─── CONFIG ──────────────────────────────────────────────────────────────────

// GLib.get_user_data_dir() is like os.path.expanduser("~/.local/share") in Python
const DATA_DIR  = GLib.build_filenamev([GLib.get_user_data_dir(), 'Progress_tracker/study-timer']);
const DATA_FILE = GLib.build_filenamev([DATA_DIR, 'sessions.json']);

// ─── HELPERS ─────────────────────────────────────────────────────────────────

/**
 * This will makse sure the folder exits. 
 * It will create the folder and the file of they do not exit.
 * Like: os.makedirs(path, exist_ok=True) in Python.
 */

function _ensureDir(){
    /**
     * 0o755 in Python = 0755 in octal JS = 493 in decimal
     * 0o455 is  permission code  ---> It tells the operating system who is allowed to do what with a folder.
     * Like drwxr-xr-x  2  user  user  study-timer/  ham kabhi kabhi dekhte he 'ls -al' command se linux file system me.
     * Therfore rwxr-xr-x = 755
     * 7        5        5
       ↑        ↑        ↑
     owner    group     others
     (you) (your team) (everyone else)

     * r    ->  4
     * w    ->  2
     * x    ->  1
     * dr   ->  directory
     * wxr  ->  2+1+4 = 7
     */

    GLib.mkdir_with_parents(DATA_DIR, 0o755);
     

}

/**
 * Read the JSON file from disk.
 * Returns the parsed object, or a fresh empty one if the file doesn't exist yet.
 */
function _readData(){
    try{
        // GLib.file_get_contents returns [ok, bytes]
        const [ok, bytes] = GLib.file_get_contents(DATA_FILE);
        if (!ok) return { sessions: [], tasks: [] };

        // bytes is a unit 8 Array, we decode it to  string, then parse JSON
        const text = new TextDecoder().decode(bytes);
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object')
            return { sessions: [], tasks: [] };

        return {
            ...data,
            sessions: Array.isArray(data.sessions) ? data.sessions : [],
            tasks: Array.isArray(data.tasks) ? data.tasks : [],
        };

    }catch (e) {
        // FIle doesn;t exist yet, ot is corrupt  - start fresh
        console.warn(`[study-timer] Could not read data file: ${e.message}`);
        return { sessions: [], tasks: [] };
    }
}

/**
 * Write the data object back to disk as json.
 * 
 * Python equivalent:
 *   with open(DATA_FILE, 'w') as f: json.dump(data, f, indent=2)
 */
function _writeData(data){
    try {
        _ensureDir();
        const text = JSON.stringify(data, null, 2) // null, 2 = pretty-print with 2 spaces
        GLib.file_set_contents(DATA_FILE, text);
    } catch (e) {
        console.error(`[study-timer] Could not write data file: ${e.message}`);
    }
}

function _formatHMS(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

function _isValidDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
        return false;
    const parsed = new Date(`${date}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

// ─── PUBLIC API ───────────────────────────────────────────────────────────────

/**
 * Save a completed study session.
 * 
 * @param {number} startTime - Unix timestamp (seconds) when session started
 * @param {number} endTime   - Unix timestamp (seconds) when session ended
 * @param {string} label     - Optional tag like "Deep Work", "Reading"
 * @param {string} note      - Optional free-text note
 * 
 * Python equivalent:
 *   def save_session(start_time, end_time, label="", note=""):
 */
export function saveSession(startTime, endTime, label = '', note = '') {
    const data = _readData();


    // Build the session record — like building a dict in Python
    const totalSeconds = endTime - startTime;
    const session = {
        date: new Date(startTime * 1000).toISOString().slice(0, 10), // "2025-06-07"
        start_time: startTime,
        end_time: endTime,
        duration_seconds: endTime - startTime,  // totalSeconds
        duration_HH_MM_SS: _formatHMS(totalSeconds),
        label: label,
        note: note,
    };

    /**
        let totalSeconds = Math.floor(this._elapsedMs / 1000);
        let hours = Math.floor(totalSeconds / 3600);
        let minutes = Math.floor((totalSeconds % 3600) / 60);
        let seconds = totalSeconds % 60;
     */

    data.sessions.push(session);
    _writeData(data);
    
    console.log(`[study-timer] Session saved: ${session.duration_seconds}s on ${session.date}`);
}

/**
 * Get ALL sessions from disk.
 * Returns a list (array) of session objects.
 */
export function getAllSessions() {
    return _readData().sessions;
}

/**
 * Get sessions for a specific date string like "2025-06-07".
 * 
 * Python equivalent:
 *   [s for s in get_all_sessions() if s['date'] == date_str]
 */
export function getSessionsByDate(dateStr) {
    return getAllSessions().filter(s => s.date === dateStr);
}

/**
 * Get total study seconds for a specific date.
 * Useful for heatmap: "how many seconds did I study on this day?"
 */
export function getTotalSecondsForDate(dateStr) {
    const sessions = getSessionsByDate(dateStr);
    // Like: sum(s['duration_seconds'] for s in sessions)
    return sessions.reduce((total, s) => total + s.duration_seconds, 0);
}

export function getAllDailyTasks() {
    return _readData().tasks;
}

export function addDailyTask(title, startDate, endDate) {
    const cleanTitle = title.trim();
    if (!cleanTitle || !_isValidDate(startDate) || !_isValidDate(endDate) || startDate > endDate)
        return null;

    const data = _readData();
    const task = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: cleanTitle,
        start_date: startDate,
        end_date: endDate,
        completed_dates: [],
    };
    data.tasks.push(task);
    _writeData(data);
    return task;
}

export function toggleDailyTask(taskId, date) {
    const data = _readData();
    const task = data.tasks.find(item => item.id === taskId);
    if (!task || !_isValidDate(date) || date < task.start_date || date > task.end_date)
        return false;

    if (!Array.isArray(task.completed_dates))
        task.completed_dates = [];
    const completionIndex = task.completed_dates.indexOf(date);
    if (completionIndex >= 0)
        task.completed_dates.splice(completionIndex, 1);
    else
        task.completed_dates.push(date);
    _writeData(data);
    return completionIndex < 0;
}

export function deleteDailyTask(taskId) {
    const data = _readData();
    const taskIndex = data.tasks.findIndex(task => task.id === taskId);
    if (taskIndex < 0)
        return false;

    data.tasks.splice(taskIndex, 1);
    _writeData(data);
    return true;
}