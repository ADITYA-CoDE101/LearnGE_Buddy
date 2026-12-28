/* extension.js
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// ------------------

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib'

// -----IMPORT EXTERNAL MODULES-------------

import {
    addDailyTask,
    deleteDailyTask,
    getAllDailyTasks,
    getAllSessions,
    saveSession,
    toggleDailyTask,
} from './db.js';

// ------------------


const Indicator = GObject.registerClass(
class Indicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, _('My Shiny Indicator'));

        //A box (container class) to hold icon + label side by side
        this._box = new St.BoxLayout({ style_class: 'panel-status-menu-box'})

        // The icon
        this._icon = new St.Icon({
            icon_name:  'timer-symbolic',
            style_class:'system-status-icon'
        });

        // A label next to icon
        this._label = new St.Label({
            text: "00:00:00",
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._box.add_child(this._icon);
        this._box.add_child(this._label);
        this.add_child(this._box);

        // Stopwatch state variables
        this._elapsedMs = 0;           // Total elapsed time in milliseconds
        this._startTime = null;        // When the stopwatch started
        this._isRunning = false;       // Is stopwatch currently running
        this._timerId   = null;        // Timer ID for updates

        // The History flags
        this._historyVisible = false;    // is history panel open right now?
        this._historyItems   = [];       // list of menu items we added (so we can remove them)

        // Session flag
        this._sessionFlg = false;        // It will monitor if the change occuers in the same session or new session
        this._activity = null;
        this._description = null;
        this._sessions = getAllSessions();
        this._tasks = getAllDailyTasks();

        // Create menu section
        this._createDashboard();
        this.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen) {
                this._sessions = getAllSessions();
                this._tasks = getAllDailyTasks();
                this._refreshStats();
                this._refreshTaskDashboard();
            }
        });
    }

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    _createDashboard() {
        const header = new St.BoxLayout({ style_class: 'study-header' });
        header.add_child(new St.Icon({
            icon_name: 'timer-symbolic',
            style_class: 'system-status-icon',
        }));
        header.add_child(new St.Label({ text: _('Study session'), style_class: 'study-title' }));
        const headerItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        headerItem.actor.add_child(header);
        headerItem.actor.reactive = false;
        this.menu.addMenuItem(headerItem);

        const timerBox = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'study-timer-panel' });
        this._displayLabel = new St.Label({ text: '00:00:00', style_class: 'study-timer' });
        this._timerStatus = new St.Label({ text: _('Ready when you are'), style_class: 'study-caption' });
        timerBox.add_child(this._displayLabel);
        timerBox.add_child(this._timerStatus);
        const timerItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        timerItem.actor.add_child(timerBox);
        timerItem.actor.reactive = false;
        this.menu.addMenuItem(timerItem);

        const stats = new St.BoxLayout({ style_class: 'study-stats' });
        const todayColumn = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
        const weekColumn = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
        todayColumn.add_child(new St.Label({ text: _('TODAY'), style_class: 'study-stat-label' }));
        weekColumn.add_child(new St.Label({ text: _('LAST 7 DAYS'), style_class: 'study-stat-label' }));
        this._todayTotal = new St.Label({ text: '0m', style_class: 'study-stat-value' });
        this._weekTotal = new St.Label({ text: '0m', style_class: 'study-stat-value' });
        todayColumn.add_child(this._todayTotal);
        weekColumn.add_child(this._weekTotal);
        stats.add_child(todayColumn);
        stats.add_child(weekColumn);
        const statsItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        statsItem.actor.add_child(stats);
        statsItem.actor.reactive = false;
        this.menu.addMenuItem(statsItem);

        this._chart = new St.BoxLayout({ style_class: 'study-chart', x_expand: true });
        const chartItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        chartItem.actor.add_child(this._chart);
        chartItem.actor.reactive = false;
        this.menu.addMenuItem(chartItem);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._createTaskDashboard();
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._myEntry = new St.Entry({
            name: 'Activity',
            hint_text: _('What are you working on?'),
            track_hover: true,
            x_expand: true,
            style_class: 'study-entry',
        });
        const entryItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        entryItem.actor.add_child(this._myEntry);
        entryItem.actor.reactive = false;
        this.menu.addMenuItem(entryItem);
        this._entry(this._myEntry);

        const controls = new St.BoxLayout({ style_class: 'study-controls' });
        this._startBtn = new St.Button({ label: _('Start'), style_class: 'stopwatch-btn stopwatch-btn-start' });
        this._startBtn.connect('clicked', () => this._start());
        controls.add_child(this._startBtn);
        this._pauseBtn = new St.Button({ label: _('Pause'), style_class: 'stopwatch-btn stopwatch-btn-pause' });
        this._pauseBtn.connect('clicked', () => this._pause());
        this._pauseBtn.reactive = false;
        controls.add_child(this._pauseBtn);
        this._resetBtn = new St.Button({ label: _('Finish'), style_class: 'stopwatch-btn stopwatch-btn-reset' });
        this._resetBtn.connect('clicked', () => this._reset());
        controls.add_child(this._resetBtn);
        this._historyBtn = new St.Button({ label: _('History'), style_class: 'stopwatch-btn stopwatch-btn-history' });
        this._historyBtn.connect('clicked', () => this._history());
        controls.add_child(this._historyBtn);
        const controlsItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        controlsItem.actor.add_child(controls);
        controlsItem.actor.reactive = false;
        this.menu.addMenuItem(controlsItem);
        this._refreshStats();
    }

    _createTaskDashboard() {
        const heading = new St.BoxLayout({ style_class: 'daily-task-heading' });
        heading.add_child(new St.Label({ text: _('Daily tasks'), style_class: 'study-title' }));
        const headingItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        headingItem.actor.add_child(heading);
        headingItem.actor.reactive = false;
        this.menu.addMenuItem(headingItem);

        const summary = new St.BoxLayout({ style_class: 'daily-task-summary' });
        const todayColumn = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
        const weekColumn = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
        todayColumn.add_child(new St.Label({ text: _('DONE TODAY'), style_class: 'study-stat-label' }));
        weekColumn.add_child(new St.Label({ text: _('7-DAY CHECK-INS'), style_class: 'study-stat-label' }));
        this._tasksTodayTotal = new St.Label({ text: '0 / 0', style_class: 'study-stat-value' });
        this._tasksWeekTotal = new St.Label({ text: '0', style_class: 'study-stat-value' });
        todayColumn.add_child(this._tasksTodayTotal);
        weekColumn.add_child(this._tasksWeekTotal);
        summary.add_child(todayColumn);
        summary.add_child(weekColumn);
        const summaryItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        summaryItem.actor.add_child(summary);
        summaryItem.actor.reactive = false;
        this.menu.addMenuItem(summaryItem);

        this._taskChart = new St.BoxLayout({ style_class: 'task-chart', x_expand: true });
        const chartItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        chartItem.actor.add_child(this._taskChart);
        chartItem.actor.reactive = false;
        this.menu.addMenuItem(chartItem);

        this._taskRows = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'daily-task-list' });
        const tasksItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        tasksItem.actor.add_child(this._taskRows);
        tasksItem.actor.reactive = false;
        this.menu.addMenuItem(tasksItem);

        this._taskTitleEntry = new St.Entry({
            hint_text: _('Add a daily task'),
            x_expand: true,
            style_class: 'study-entry',
        });
        const titleItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        titleItem.actor.add_child(this._taskTitleEntry);
        titleItem.actor.reactive = false;
        this.menu.addMenuItem(titleItem);

        const today = new Date();
        const startDate = this._dateKey(today);
        const endDate = new Date(today);
        endDate.setDate(endDate.getDate() + 7);
        const dates = new St.BoxLayout({ style_class: 'daily-task-dates' });
        this._taskStartEntry = new St.Entry({
            text: startDate,
            hint_text: _('Start YYYY-MM-DD'),
            x_expand: true,
            style_class: 'study-entry',
        });
        this._taskEndEntry = new St.Entry({
            text: this._dateKey(endDate),
            hint_text: _('End YYYY-MM-DD'),
            x_expand: true,
            style_class: 'study-entry',
        });
        dates.add_child(this._taskStartEntry);
        dates.add_child(this._taskEndEntry);
        const datesItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        datesItem.actor.add_child(dates);
        datesItem.actor.reactive = false;
        this.menu.addMenuItem(datesItem);

        const form = new St.BoxLayout({ style_class: 'daily-task-submit' });
        this._taskFeedback = new St.Label({ text: '', style_class: 'daily-task-feedback', x_expand: true });
        form.add_child(this._taskFeedback);
        const addButton = new St.Button({ label: _('Add task'), style_class: 'task-add-button' });
        addButton.connect('clicked', () => this._addDailyTask());
        form.add_child(addButton);
        const formItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        formItem.actor.add_child(form);
        formItem.actor.reactive = false;
        this.menu.addMenuItem(formItem);

        this._taskTitleEntry.get_clutter_text().connect('key-press-event', (_actor, event) => {
            if (event.get_key_symbol() === Clutter.KEY_Return) {
                this._addDailyTask();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this._refreshTaskDashboard();
    }

    _addDailyTask() {
        const title = this._taskTitleEntry.get_text().trim();
        const startDate = this._taskStartEntry.get_text().trim();
        const endDate = this._taskEndEntry.get_text().trim();
        if (!title || !this._isValidDateKey(startDate) || !this._isValidDateKey(endDate) || startDate > endDate) {
            this._taskFeedback.text = _('Enter a task and a valid date range');
            return;
        }

        const task = addDailyTask(title, startDate, endDate);
        if (!task) {
            this._taskFeedback.text = _('Could not add this task');
            return;
        }

        this._tasks = getAllDailyTasks();
        this._taskTitleEntry.set_text('');
        this._taskFeedback.text = _('Task added');
        this._refreshTaskDashboard();
    }

    _refreshTaskDashboard() {
        if (!this._taskRows)
            return;

        const today = this._dateKey(new Date());
        const activeTasks = this._tasks.filter(task => task.start_date <= today && task.end_date >= today);
        const completedToday = activeTasks.filter(task => (task.completed_dates || []).includes(today)).length;
        this._tasksTodayTotal.text = `${completedToday} / ${activeTasks.length}`;

        const dailyCounts = [];
        for (let offset = 6; offset >= 0; offset--) {
            const date = new Date();
            date.setDate(date.getDate() - offset);
            const key = this._dateKey(date);
            const count = this._tasks.reduce((total, task) => total + ((task.completed_dates || []).includes(key) ? 1 : 0), 0);
            dailyCounts.push({ key, count, label: date.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 1) });
        }
        this._tasksWeekTotal.text = String(dailyCounts.reduce((total, day) => total + day.count, 0));
        this._taskChart.destroy_all_children();
        const maxCount = Math.max(1, ...dailyCounts.map(day => day.count));
        dailyCounts.forEach(day => {
            const column = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.END, style_class: 'task-chart-column' });
            const bar = new St.Widget({
                style_class: `task-chart-bar${day.key === today ? ' task-chart-today' : ''}`,
                x_expand: true,
                y_align: Clutter.ActorAlign.END,
                style: `height: ${Math.max(3, Math.round(day.count / maxCount * 34))}px;`,
            });
            column.add_child(bar);
            column.add_child(new St.Label({ text: day.label, style_class: 'task-chart-label' }));
            this._taskChart.add_child(column);
        });

        this._taskRows.destroy_all_children();
        if (this._tasks.length === 0) {
            this._taskRows.add_child(new St.Label({ text: _('No daily tasks yet'), style_class: 'daily-task-empty' }));
            return;
        }

        const statusOrder = task => task.start_date > today ? 1 : task.end_date < today ? 2 : 0;
        [...this._tasks].sort((first, second) => statusOrder(first) - statusOrder(second) || first.start_date.localeCompare(second.start_date)).forEach(task => {
            const row = new St.BoxLayout({ style_class: 'daily-task-row' });
            const details = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
            details.add_child(new St.Label({ text: task.title, style_class: 'daily-task-name' }));
            details.add_child(new St.Label({ text: `${task.start_date} - ${task.end_date}`, style_class: 'daily-task-period' }));
            row.add_child(details);

            const isScheduledToday = task.start_date <= today && task.end_date >= today;
            const isCompletedToday = (task.completed_dates || []).includes(today);
            const completionButton = new St.Button({
                label: isScheduledToday ? (isCompletedToday ? _('Done') : _('Mark done')) : (today < task.start_date ? _('Upcoming') : _('Ended')),
                style_class: `task-check-button${isCompletedToday ? ' task-check-done' : ''}`,
                reactive: isScheduledToday,
            });
            if (isScheduledToday) {
                completionButton.connect('clicked', () => {
                    toggleDailyTask(task.id, today);
                    this._tasks = getAllDailyTasks();
                    this._refreshTaskDashboard();
                });
            }
            row.add_child(completionButton);

            const removeButton = new St.Button({ label: _('Remove'), style_class: 'task-remove-button' });
            removeButton.connect('clicked', () => {
                deleteDailyTask(task.id);
                this._tasks = getAllDailyTasks();
                this._refreshTaskDashboard();
            });
            row.add_child(removeButton);
            this._taskRows.add_child(row);
        });
    }

    _dateKey(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    _isValidDateKey(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
            return false;
        const date = new Date(`${value}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) && this._dateKey(date) === value;
    }

    _createMenuItems() {

        // ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼** line 51
         // Simple: text-only menu item with icon via PopupImageMenuItem
        let item = new PopupMenu.PopupImageMenuItem(
            'The Study Time! ',   // label
            'timer-symbolic'              // icon shown on the left
        );

        let item2 = new PopupMenu.PopupImageMenuItem(
            "CDS Prep",
            'battery-lightning-symbolic'
        );

        
        this.menu.addMenuItem(item);
        this.menu.addMenuItem(item2);

        // ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼**


        let displayBox = new St.BoxLayout({ 
            orientation: Clutter.Orientation.VERTICAL 
        });

        // large time display
        this._displayLabel = new St.Label({
            text: '00:00:00',
        });
        displayBox.add_child(this._displayLabel);

        let displayItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        displayItem.actor.add_child(displayBox);
        displayItem.actor.reactive      = false;
        displayItem.actor.track_hover   = false;
        this._displayLabel.reactive     = false;
        this._displayLabel.can_focus    = false;
        // Prevent clicks from bubbling to the menu (stops menu closing)
        displayItem.actor.connect('button-press-event', () => Clutter.EVENT_STOP);
        displayItem.actor.connect('button-release-event', () => Clutter.EVENT_STOP);
        this.menu.addMenuItem(displayItem);

        // Separator
        // let separator = new PopupMenu.PopupSeparatorMenuItem();
        // this.menu.addMenuItem(separator);            OR ↓
        //                                                 ↓
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

       
        // Input field
        this._myEntry = new St.Entry({
            name: 'Activity',
            hint_text: 'Activity: Study, portsweger...',
            track_hover: true,
            x_expand: true,
        });

        // Add entry to menu
        let entryItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        entryItem.actor.add_child(this._myEntry);
        this.menu.addMenuItem(entryItem);
        this._entry(this._myEntry);


        // Button box
        let buttonBox = new St.BoxLayout({
            style_class: 'panel-status-menu-box'
        });

        // ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

        // Start button
        this._startBtn = new St.Button({
            label: '▶ Start',
            style_class: 'stopwatch-btn stopwatch-btn-start'
        });
        this._startBtn.connect('clicked', () => this._start());
        buttonBox.add_child(this._startBtn);

        // ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

        // Pause button
        this._pauseBtn = new St.Button({
            label: '⏸ Pause',
            style_class: 'stopwatch-btn stopwatch-btn-pause'
        });
        this._pauseBtn.connect('clicked', () => this._pause());
        this._pauseBtn.reactive = false;  // Disabled until started
        buttonBox.add_child(this._pauseBtn);

        // ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

        // Reset button
        this._resetBtn = new St.Button({
            label: '⟲ Reset',
            style_class: 'stopwatch-btn stopwatch-btn-reset'
        });
        this._resetBtn.connect('clicked', () => this._reset());
        buttonBox.add_child(this._resetBtn);

        // ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

        this._historyBtn = new St.Button({
            label: "History",
            style_class: 'stopwatch-btn stopwatch-btn-pause'
        })
        this._historyBtn.connect('clicked', () => this._history());
        buttonBox.add_child(this._historyBtn);

        // ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

        // Add items to menu
        let btnItem = new PopupMenu.PopupBaseMenuItem({ activate: false });
        btnItem.actor.add_child(buttonBox);
        this.menu.addMenuItem(btnItem);
    }

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    _entry( entryField ) {
        // Here we are grabbing the internal text actors to listen for the key presses
        const entryClutterText = entryField.get_clutter_text();

        // Store on 'this' so we can disconnect later
        this._keyPressId = entryClutterText.connect('key-press-event', (actor, event) => {
            //Check if the pressed key is Enter
            if (event.get_key_symbol() === Clutter.KEY_Return) {
                const activity = entryField.get_text().trim();
                if (activity) {
                    this._activity = activity;
                    entryField.set_text(activity);
                }
                this._start();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        })

         // Store the clutter text too, so we can disconnect from it
        this._entryClutterText = entryClutterText;

    }

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    _start() {
        if (this._isRunning)
            return;

        if (!this._sessionFlg) {
            const activity = this._myEntry.get_text().trim();
            this._activity = activity || this._activity || _('Study session');
            this._sessionFlg = true;
            this._myEntry.reactive = false;
        }

        this._isRunning = true;
        this._startTime = GLib.get_monotonic_time() / 1000 - this._elapsedMs;

        this._timerStatus.text = this._activity || _('Session in progress');
        this._updateDisplay();
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            this._updateDisplay();
            return GLib.SOURCE_CONTINUE;
        });

        // Update button states
        this._startBtn.reactive = false;
        this._pauseBtn.reactive = true;
    }

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    _pause() {

        if (this._isRunning) {
            this._elapsedMs = GLib.get_monotonic_time() /1000 - this._startTime;
            this._isRunning = false;
            
            // Remove timer
            if (this._timerId) {
                GLib.source_remove(this._timerId);
                this._timerId = null;
            }

            // Update button states
            this._startBtn.reactive = true;
            this._pauseBtn.reactive = false;
            this._timerStatus.text = _('Paused');
            this._updateDisplay();
        }
    }

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    _reset() {
        // Stop the timer if running
        if (this._isRunning) {
            this._pause();
        }

        // ----Database(JSON)--------------
        const end   = Math.floor(Date.now() / 1000);
        const start = end - Math.floor(this._elapsedMs / 1000);
        const duration = Math.floor(this._elapsedMs / 1000);

        // only save if there's something worth saving . I also meed to add a prompt at will ask to save or not.
        if(duration >= 5) {
            saveSession(start, end, this._activity, '');
            console.log(`[study-timer] Saved ${duration}s session`);
        }

        // reset the _sessionflag
        this._sessionFlg = false;
        this._activity = null;

        // Reset all values
        this._elapsedMs = 0;
        this._startTime = null;

        // Reset the Entry value
        this._myEntry.set_text('');
        this._myEntry.reactive = true;   // ready for next session immediately

        
        // Update displays
        this._updateDisplay();
        
        // Reset button states
        this._startBtn.reactive = true;
        this._pauseBtn.reactive = false;
        this._timerStatus.text = _('Ready when you are');
        this._sessions = getAllSessions();
        this._refreshStats();
    }
// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼


    _history() {

    // ─── CASE 1: History is visible → HIDE it ───────────────────
    if (this._historyVisible) {

        // Remove every item we previously added
        // Like: for item in self._history_items: item.destroy()
        this._historyItems.forEach(item => item.destroy());

        // Clear the list — like self._history_items.clear()
        this._historyItems = [];

        this._historyVisible = false;
        this._historyBtn.label = _('History');
        return;  // stop here, nothing more to do
    }

    // ─── CASE 2: History is hidden → SHOW it ────────────────────
    this._historyVisible = true;
    this._historyBtn.label = _('Hide history');

    const sessions = this._sessions;

    // If no sessions saved yet, show a friendly message
    if (sessions.length === 0) {
        let emptyItem = new PopupMenu.PopupMenuItem(_('No sessions yet'));
        emptyItem.reactive = false;  // not clickable
        this.menu.addMenuItem(emptyItem);
        this._historyItems.push(emptyItem);  // remember it so we can remove it later
        return;
    }

    // Add a separator first so history looks separate from buttons
    let sep = new PopupMenu.PopupSeparatorMenuItem();
    this.menu.addMenuItem(sep);
    this._historyItems.push(sep);

    // Loop through sessions — most recent first
    // Like: for session in reversed(sessions):
    const reversed = [...sessions].reverse().slice(0, 8);

    reversed.forEach(session => {
        // Build a readable label for each session
        // e.g.  "2026-07-04  |  01:30:00  |  study"
        const label = `${session.date}  |  ${session.duration_HH_MM_SS}  |  ${session.label || _('Study session')}`;

        let row = new PopupMenu.PopupMenuItem(label);
        row.reactive = false;  // just display, not clickable for now
        this.menu.addMenuItem(row);
        this._historyItems.push(row);  // remember it
    });
}

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    _refreshStats(updateChart = true) {
        if (!updateChart) {
            const liveSeconds = Math.floor(this._elapsedMs / 1000);
            this._todayTotal.text = this._formatDuration(this._todaySavedSeconds + liveSeconds);
            this._weekTotal.text = this._formatDuration(this._weekSavedSeconds + liveSeconds);
            if (this._todayBar) {
                const height = Math.min(48, Math.max(3, Math.round((this._todaySavedSeconds + liveSeconds) / this._chartMaxSeconds * 48)));
                this._todayBar.style = `height: ${height}px;`;
            }
            return;
        }

        const now = new Date();
        const todayKey = now.toISOString().slice(0, 10);
        const days = [];
        const secondsByDay = new Map();
        for (const session of this._sessions) {
            if (session.date)
                secondsByDay.set(session.date, (secondsByDay.get(session.date) || 0) + Number(session.duration_seconds || 0));
        }
        for (let offset = 6; offset >= 0; offset--) {
            const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
            const key = day.toISOString().slice(0, 10);
            days.push({
                key,
                seconds: secondsByDay.get(key) || 0,
                label: day.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }).slice(0, 1),
            });
        }

        this._todaySavedSeconds = days[6].seconds;
        this._weekSavedSeconds = days.reduce((total, day) => total + day.seconds, 0);
        this._todayTotal.text = this._formatDuration(this._todaySavedSeconds + Math.floor(this._elapsedMs / 1000));
        this._weekTotal.text = this._formatDuration(this._weekSavedSeconds + Math.floor(this._elapsedMs / 1000));

        this._chart.destroy_all_children();
        const maxSeconds = Math.max(1, ...days.map(day => day.seconds));
        this._chartMaxSeconds = maxSeconds;
        days.forEach(day => {
            const column = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                x_expand: true,
                y_align: Clutter.ActorAlign.END,
                style_class: 'study-chart-column',
            });
            const bar = new St.Widget({
                style_class: `study-chart-bar${day.key === todayKey ? ' study-chart-today' : ''}`,
                x_expand: true,
                y_align: Clutter.ActorAlign.END,
                style: `height: ${Math.min(48, Math.max(3, Math.round((day.seconds + (day.key === todayKey ? Math.floor(this._elapsedMs / 1000) : 0)) / maxSeconds * 48)))}px;`,
            });
            column.add_child(bar);
            if (day.key === todayKey)
                this._todayBar = bar;
            column.add_child(new St.Label({ text: day.label, style_class: 'study-chart-label' }));
            this._chart.add_child(column);
        });
    }

    _formatDuration(seconds) {
        if (seconds < 60)
            return `${seconds}s`;
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
    }

    _updateDisplay() {
        // Calculate elapsed time
        if (this._isRunning) {
            this._elapsedMs = GLib.get_monotonic_time() / 1000 - this._startTime;
        }

        // Format time as HH:MM:SS
        let totalSeconds = Math.floor(this._elapsedMs / 1000);
        let hours = Math.floor(totalSeconds / 3600);
        let minutes = Math.floor((totalSeconds % 3600) / 60);
        let seconds = totalSeconds % 60;
        
        let timeStr = this._formatTime(hours, minutes, seconds);

        // Update labels
        this._label.text = timeStr;
        this._displayLabel.text = timeStr;
        this._refreshStats(false);
    }

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    _formatTime(hours, minutes, seconds) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }

// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼

    destroy() {
        // Disconnect signal handler — prevents memory leak
        if (this._keyPressId && this._entryClutterText) {
            this._entryClutterText.disconnect(this._keyPressId);
            this._keyPressId = null;
        }

        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        super.destroy();
    }
});

export default class IndicatorExampleExtension extends Extension {
    enable() {
        try {
            this._indicator = new Indicator();
            Main.panel.addToStatusArea(this.uuid, this._indicator);
            console.log("Activated ✅");
        } catch (e1) {
            console.error(e1);
            // best-effort cleanup
            try {
                if (this._indicator) {
                    this._indicator.destroy();
                }
            } catch (e2) {
                console.error(e2);
            }
            this._indicator = null;
        }
    }

    disable() {
        try {
            if (this._indicator) {
                this._indicator.destroy();
                this._indicator = null;
            }
            console.log("Deactivated ❌");
        } catch (e) {
            console.error(e)
            this._indicator = null;
        }
    }
}



// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼** line [0000-9999]   :   coppied from .
// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼      :   Function seprator.
// ⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼⎼    :   Internal block serparator.