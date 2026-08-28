#include "httplib.h"

#include <algorithm>
#include <cctype>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <queue>
#include <regex>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

using namespace std;

struct Process
{
    int pid;
    int arrivalTime;
    int burstTime;
    int priority;
    int completionTime;
    int waitingTime;
    int turnaroundTime;
    int remainingTime;
};

struct GanttSegment {
    int pid;
    int start;
    int end;
};

struct SimulationResult {
    vector<Process> processes;
    vector<GanttSegment> gantt;
    double averageWaitingTime = 0;
    double averageTurnaroundTime = 0;
    double cpuUtilization = 0;
    double throughput = 0;
};

static void addSegment(vector<GanttSegment> &gantt, int pid, int start, int end) {
    if (start >= end) return;
    if (!gantt.empty() && gantt.back().pid == pid && gantt.back().end == start) {
        gantt.back().end = end;
    } else {
        gantt.push_back({pid, start, end});
    }
}

static void finalizeMetrics(SimulationResult &result) {
    if (result.processes.empty()) return;

    int totalWaiting = 0;
    int totalTurnaround = 0;
    int totalBurst = 0;
    int minArrival = numeric_limits<int>::max();
    int maxCompletion = 0;

    for (auto &p : result.processes) {
        p.turnaroundTime = p.completionTime - p.arrivalTime;
        p.waitingTime = p.turnaroundTime - p.burstTime;
        totalWaiting += p.waitingTime;
        totalTurnaround += p.turnaroundTime;
        totalBurst += p.burstTime;
        minArrival = min(minArrival, p.arrivalTime);
        maxCompletion = max(maxCompletion, p.completionTime);
    }

    int duration = max(1, maxCompletion - minArrival);
    result.averageWaitingTime = static_cast<double>(totalWaiting) / result.processes.size();
    result.averageTurnaroundTime = static_cast<double>(totalTurnaround) / result.processes.size();
    result.cpuUtilization = (static_cast<double>(totalBurst) / duration) * 100.0;
    result.throughput = static_cast<double>(result.processes.size()) / duration;

    sort(result.processes.begin(), result.processes.end(), [](const Process &a, const Process &b) {
        return a.pid < b.pid;
    });
}

vector<Process> fcfs(vector<Process> processes, vector<GanttSegment> &gantt) {
    sort(processes.begin(), processes.end(), [](const Process &a, const Process &b) {
        if (a.arrivalTime != b.arrivalTime) return a.arrivalTime < b.arrivalTime;
        return a.pid < b.pid;
    });

    int time = 0;
    for (auto &p : processes) {
        if (time < p.arrivalTime) {
            addSegment(gantt, 0, time, p.arrivalTime);
            time = p.arrivalTime;
        }
        addSegment(gantt, p.pid, time, time + p.burstTime);
        time += p.burstTime;
        p.completionTime = time;
        p.remainingTime = 0;
    }
    return processes;
}

vector<Process> sjf(vector<Process> processes, vector<GanttSegment> &gantt) {
    int n = static_cast<int>(processes.size());
    vector<bool> done(n, false);
    int completed = 0;
    int time = 0;

    while (completed < n) {
        int chosen = -1;
        for (int i = 0; i < n; ++i) {
            if (!done[i] && processes[i].arrivalTime <= time) {
                if (chosen == -1 ||
                    processes[i].burstTime < processes[chosen].burstTime ||
                    (processes[i].burstTime == processes[chosen].burstTime && processes[i].arrivalTime < processes[chosen].arrivalTime) ||
                    (processes[i].burstTime == processes[chosen].burstTime && processes[i].arrivalTime == processes[chosen].arrivalTime && processes[i].pid < processes[chosen].pid)) {
                    chosen = i;
                }
            }
        }

        if (chosen == -1) {
            int nextArrival = numeric_limits<int>::max();
            for (int i = 0; i < n; ++i) if (!done[i]) nextArrival = min(nextArrival, processes[i].arrivalTime);
            addSegment(gantt, 0, time, nextArrival);
            time = nextArrival;
            continue;
        }

        addSegment(gantt, processes[chosen].pid, time, time + processes[chosen].burstTime);
        time += processes[chosen].burstTime;
        processes[chosen].completionTime = time;
        processes[chosen].remainingTime = 0;
        done[chosen] = true;
        completed++;
    }
    return processes;
}

vector<Process> srtf(vector<Process> processes, vector<GanttSegment> &gantt) {
    int n = static_cast<int>(processes.size());
    int completed = 0;
    int time = 0;
    for (auto &p : processes) p.remainingTime = p.burstTime;

    while (completed < n) {
        int chosen = -1;
        for (int i = 0; i < n; ++i) {
            if (processes[i].arrivalTime <= time && processes[i].remainingTime > 0) {
                if (chosen == -1 ||
                    processes[i].remainingTime < processes[chosen].remainingTime ||
                    (processes[i].remainingTime == processes[chosen].remainingTime && processes[i].arrivalTime < processes[chosen].arrivalTime) ||
                    (processes[i].remainingTime == processes[chosen].remainingTime && processes[i].arrivalTime == processes[chosen].arrivalTime && processes[i].pid < processes[chosen].pid)) {
                    chosen = i;
                }
            }
        }

        if (chosen == -1) {
            int nextArrival = numeric_limits<int>::max();
            for (const auto &p : processes) if (p.remainingTime > 0) nextArrival = min(nextArrival, p.arrivalTime);
            addSegment(gantt, 0, time, nextArrival);
            time = nextArrival;
            continue;
        }

        addSegment(gantt, processes[chosen].pid, time, time + 1);
        processes[chosen].remainingTime--;
        time++;
        if (processes[chosen].remainingTime == 0) {
            processes[chosen].completionTime = time;
            completed++;
        }
    }
    return processes;
}

vector<Process> priorityNP(vector<Process> processes, vector<GanttSegment> &gantt) {
    int n = static_cast<int>(processes.size());
    vector<bool> done(n, false);
    int completed = 0;
    int time = 0;

    while (completed < n) {
        int chosen = -1;
        for (int i = 0; i < n; ++i) {
            if (!done[i] && processes[i].arrivalTime <= time) {
                if (chosen == -1 ||
                    processes[i].priority < processes[chosen].priority ||
                    (processes[i].priority == processes[chosen].priority && processes[i].arrivalTime < processes[chosen].arrivalTime) ||
                    (processes[i].priority == processes[chosen].priority && processes[i].arrivalTime == processes[chosen].arrivalTime && processes[i].pid < processes[chosen].pid)) {
                    chosen = i;
                }
            }
        }

        if (chosen == -1) {
            int nextArrival = numeric_limits<int>::max();
            for (int i = 0; i < n; ++i) if (!done[i]) nextArrival = min(nextArrival, processes[i].arrivalTime);
            addSegment(gantt, 0, time, nextArrival);
            time = nextArrival;
            continue;
        }

        addSegment(gantt, processes[chosen].pid, time, time + processes[chosen].burstTime);
        time += processes[chosen].burstTime;
        processes[chosen].completionTime = time;
        processes[chosen].remainingTime = 0;
        done[chosen] = true;
        completed++;
    }
    return processes;
}

vector<Process> priorityP(vector<Process> processes, vector<GanttSegment> &gantt) {
    int n = static_cast<int>(processes.size());
    int completed = 0;
    int time = 0;
    for (auto &p : processes) p.remainingTime = p.burstTime;

    while (completed < n) {
        int chosen = -1;
        for (int i = 0; i < n; ++i) {
            if (processes[i].arrivalTime <= time && processes[i].remainingTime > 0) {
                if (chosen == -1 ||
                    processes[i].priority < processes[chosen].priority ||
                    (processes[i].priority == processes[chosen].priority && processes[i].arrivalTime < processes[chosen].arrivalTime) ||
                    (processes[i].priority == processes[chosen].priority && processes[i].arrivalTime == processes[chosen].arrivalTime && processes[i].pid < processes[chosen].pid)) {
                    chosen = i;
                }
            }
        }

        if (chosen == -1) {
            int nextArrival = numeric_limits<int>::max();
            for (const auto &p : processes) if (p.remainingTime > 0) nextArrival = min(nextArrival, p.arrivalTime);
            addSegment(gantt, 0, time, nextArrival);
            time = nextArrival;
            continue;
        }

        addSegment(gantt, processes[chosen].pid, time, time + 1);
        processes[chosen].remainingTime--;
        time++;
        if (processes[chosen].remainingTime == 0) {
            processes[chosen].completionTime = time;
            completed++;
        }
    }
    return processes;
}

vector<Process> roundRobin(vector<Process> processes, vector<GanttSegment> &gantt, int quantum) {
    int n = static_cast<int>(processes.size());
    for (auto &p : processes) p.remainingTime = p.burstTime;
    sort(processes.begin(), processes.end(), [](const Process &a, const Process &b) {
        if (a.arrivalTime != b.arrivalTime) return a.arrivalTime < b.arrivalTime;
        return a.pid < b.pid;
    });

    queue<int> ready;
    int time = 0;
    int completed = 0;
    int next = 0;

    while (completed < n) {
        while (next < n && processes[next].arrivalTime <= time) {
            ready.push(next++);
        }

        if (ready.empty()) {
            int jump = processes[next].arrivalTime;
            addSegment(gantt, 0, time, jump);
            time = jump;
            continue;
        }

        int idx = ready.front();
        ready.pop();
        int slice = min(quantum, processes[idx].remainingTime);
        addSegment(gantt, processes[idx].pid, time, time + slice);
        time += slice;
        processes[idx].remainingTime -= slice;

        while (next < n && processes[next].arrivalTime <= time) {
            ready.push(next++);
        }

        if (processes[idx].remainingTime > 0) {
            ready.push(idx);
        } else {
            processes[idx].completionTime = time;
            completed++;
        }
    }
    return processes;
}

static string readFile(const string &path, const string &type, httplib::Response &res) {
    ifstream file(path, ios::binary);
    if (!file) {
        res.status = 404;
        return "File not found";
    }
    stringstream buffer;
    buffer << file.rdbuf();
    res.set_content(buffer.str(), type);
    return "";
}

static string escapeJson(const string &value) {
    string out;
    for (char c : value) {
        if (c == '"' || c == '\\') out.push_back('\\');
        out.push_back(c);
    }
    return out;
}

static int extractInt(const string &text, const string &key, int defaultValue = 0) {
    regex re("\"" + key + "\"\\s*:\\s*(-?\\d+)");
    smatch match;
    if (regex_search(text, match, re)) return stoi(match[1]);
    return defaultValue;
}

static string extractString(const string &text, const string &key) {
    regex re("\"" + key + "\"\\s*:\\s*\"([^\"]*)\"");
    smatch match;
    if (regex_search(text, match, re)) return match[1];
    return "";
}

static vector<Process> extractProcesses(const string &body) {
    vector<Process> processes;
    size_t processesPos = body.find("\"processes\"");
    if (processesPos == string::npos) return processes;
    size_t arrayStart = body.find('[', processesPos);
    size_t arrayEnd = body.find(']', arrayStart);
    if (arrayStart == string::npos || arrayEnd == string::npos) return processes;

    string arrayText = body.substr(arrayStart, arrayEnd - arrayStart + 1);
    regex objectRe("\\{[^\\}]*\\}");
    auto begin = sregex_iterator(arrayText.begin(), arrayText.end(), objectRe);
    auto end = sregex_iterator();

    for (auto it = begin; it != end; ++it) {
        string obj = it->str();
        Process p{};
        p.pid = extractInt(obj, "pid");
        p.arrivalTime = extractInt(obj, "arrivalTime");
        p.burstTime = extractInt(obj, "burstTime");
        p.priority = extractInt(obj, "priority");
        p.completionTime = 0;
        p.waitingTime = 0;
        p.turnaroundTime = 0;
        p.remainingTime = p.burstTime;
        processes.push_back(p);
    }
    return processes;
}

static void validateInput(const string &algorithm, const vector<Process> &processes, int quantum) {
    if (algorithm.empty()) throw invalid_argument("Algorithm is required.");
    if (processes.empty()) throw invalid_argument("At least one process is required.");
    if (algorithm == "RR" && quantum <= 0) throw invalid_argument("Time Quantum must be greater than 0.");
    for (const auto &p : processes) {
        if (p.pid <= 0) throw invalid_argument("PID must be greater than 0.");
        if (p.arrivalTime < 0) throw invalid_argument("Arrival Time must be at least 0.");
        if (p.burstTime <= 0) throw invalid_argument("Burst Time must be greater than 0.");
        if (p.priority < 0) throw invalid_argument("Priority must be at least 0.");
    }
}

static SimulationResult simulate(const string &algorithm, vector<Process> processes, int quantum) {
    SimulationResult result;
    if (algorithm == "FCFS") result.processes = fcfs(processes, result.gantt);
    else if (algorithm == "SJF_NP") result.processes = sjf(processes, result.gantt);
    else if (algorithm == "SJF_P") result.processes = srtf(processes, result.gantt);
    else if (algorithm == "PRIORITY_NP") result.processes = priorityNP(processes, result.gantt);
    else if (algorithm == "PRIORITY_P") result.processes = priorityP(processes, result.gantt);
    else if (algorithm == "RR") result.processes = roundRobin(processes, result.gantt, quantum);
    else throw invalid_argument("Unknown scheduling algorithm.");

    finalizeMetrics(result);
    return result;
}

static string toJson(const SimulationResult &result) {
    ostringstream out;
    out << fixed << setprecision(2);
    out << "{";
    out << "\"processes\":[";
    for (size_t i = 0; i < result.processes.size(); ++i) {
        const auto &p = result.processes[i];
        if (i) out << ",";
        out << "{"
            << "\"pid\":" << p.pid << ","
            << "\"arrivalTime\":" << p.arrivalTime << ","
            << "\"burstTime\":" << p.burstTime << ","
            << "\"priority\":" << p.priority << ","
            << "\"completionTime\":" << p.completionTime << ","
            << "\"waitingTime\":" << p.waitingTime << ","
            << "\"turnaroundTime\":" << p.turnaroundTime
            << "}";
    }
    out << "],";
    out << "\"averages\":{"
        << "\"waitingTime\":" << result.averageWaitingTime << ","
        << "\"turnaroundTime\":" << result.averageTurnaroundTime << ","
        << "\"cpuUtilization\":" << result.cpuUtilization << ","
        << "\"throughput\":" << result.throughput
        << "},";
    out << "\"gantt\":[";
    for (size_t i = 0; i < result.gantt.size(); ++i) {
        const auto &g = result.gantt[i];
        if (i) out << ",";
        out << "{"
            << "\"pid\":" << g.pid << ","
            << "\"label\":\"" << (g.pid == 0 ? "IDLE" : "P" + to_string(g.pid)) << "\","
            << "\"start\":" << g.start << ","
            << "\"end\":" << g.end
            << "}";
    }
    out << "]}";
    return out.str();
}

int main() {
    httplib::Server server;

    server.Get("/", [](const httplib::Request &, httplib::Response &res) {
        readFile("index.html", "text/html", res);
    });
    server.Get("/style.css", [](const httplib::Request &, httplib::Response &res) {
        readFile("style.css", "text/css", res);
    });
    server.Get("/script.js", [](const httplib::Request &, httplib::Response &res) {
        readFile("script.js", "application/javascript", res);
    });

    server.Post("/simulate", [](const httplib::Request &req, httplib::Response &res) {
        try {
            string algorithm = extractString(req.body, "algorithm");
            int quantum = extractInt(req.body, "timeQuantum", 0);
            vector<Process> processes = extractProcesses(req.body);
            validateInput(algorithm, processes, quantum);
            SimulationResult result = simulate(algorithm, processes, quantum);
            res.set_content(toJson(result), "application/json");
        } catch (const exception &ex) {
            res.status = 400;
            res.set_content("{\"error\":\"" + escapeJson(ex.what()) + "\"}", "application/json");
        }
    });

    if (!server.listen("127.0.0.1", 8080)) {
        cerr << "Unable to start server on port 8080." << endl;
        return 1;
    }
    return 0;
}
