# CPU Scheduling Simulator

A web-based CPU scheduling simulator for an Operating Systems lab. It lets you enter process details, choose a scheduling algorithm, and view calculated metrics alongside a Gantt-chart timeline.

## Features

- FCFS (First Come, First Served)
- SJF non-preemptive and preemptive (Shortest Remaining Time First)
- Priority scheduling, non-preemptive and preemptive
- Round Robin scheduling with a configurable time quantum
- Process completion, waiting, and turnaround times
- Average waiting and turnaround times, CPU utilization, and throughput
- Visual Gantt chart, including CPU idle periods
- Sample data, input validation, and a responsive interface

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Application layout and controls |
| `style.css` | User-interface styling |
| `script.js` | Browser-side input handling and result rendering |
| `server.cpp` | C++ HTTP server and scheduling implementations |
| `httplib.h` | Header-only HTTP library used by the server |

## Requirements

- A C++17-compatible compiler, such as `g++`
- A modern web browser

No separate package installation is required; `httplib.h` is included in the project.

## Build and run

From the project directory, compile the server:

```powershell
g++ -std=c++17 -O2 server.cpp -o server.exe
```

Start it:

```powershell
.\server.exe
```

Then open [http://127.0.0.1:8080](http://127.0.0.1:8080) in a browser. Keep the terminal open while using the application. Stop the server with `Ctrl+C`.

## How to use

1. Choose an algorithm from the **Algorithm** menu.
2. Enter the number of processes and select **Generate**, or select **Load Sample Data**.
3. Fill in each process's PID, arrival time, burst time, and priority. A lower priority number is treated as higher priority.
4. For Round Robin, enter a positive time quantum.
5. Select **Run Simulation** to see the metrics, process table, and Gantt chart.

## Metrics

- **Waiting time:** time a process spends in the ready queue.
- **Turnaround time:** completion time minus arrival time.
- **CPU utilization:** percentage of the scheduling interval during which the CPU executes processes.
- **Throughput:** completed processes per unit of scheduling time.

## Notes

- Arrival times and priorities must be zero or greater.
- PIDs, burst times, and the Round Robin time quantum must be positive integers.
- PIDs must be unique.
