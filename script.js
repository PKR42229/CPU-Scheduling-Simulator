const algorithmSelect = document.getElementById("algorithm");
const quantumWrap = document.getElementById("quantumWrap");
const timeQuantum = document.getElementById("timeQuantum");
const processCount = document.getElementById("processCount");
const processBody = document.getElementById("processBody");
const resultBody = document.getElementById("resultBody");
const ganttChart = document.getElementById("ganttChart");
const ganttLegend = document.getElementById("ganttLegend");
const message = document.getElementById("message");
const runBtn = document.getElementById("runBtn");
const runSpinner = document.getElementById("runSpinner");
const statusPill = document.querySelector(".status-pill");

const colors = ["#3b82f6", "#22c55e", "#f97316", "#8b5cf6", "#06b6d4", "#ef4444", "#eab308", "#14b8a6", "#f43f5e", "#6366f1"];

const algorithmDescriptions = {
    "FCFS": "First Come First Serve - Execute processes in arrival order",
    "SJF_NP": "Shortest Job First (Non-Preemptive) - Execute shortest available process",
    "SJF_P": "Shortest Job First (Preemptive) - Always execute the shortest remaining process",
    "PRIORITY_NP": "Priority (Non-Preemptive) - Execute highest priority available process",
    "PRIORITY_P": "Priority (Preemptive) - Always execute highest priority process",
    "RR": "Round Robin - Time sharing with fixed time quantum"
};

function updateAlgorithmDescription() {
    const desc = document.getElementById("algorithmDesc");
    if (desc) {
        desc.textContent = algorithmDescriptions[algorithmSelect.value] || "";
    }
}

function showMessage(text, isError = true) {
    message.textContent = text;
    message.style.color = isError ? "#ef4444" : "#22c55e";
}

function setStatus(text) {
    if (statusPill) statusPill.textContent = text;
}

function toggleQuantum() {
    quantumWrap.classList.toggle("hidden", algorithmSelect.value !== "RR");
    algorithmSelect.dataset.selected = algorithmSelect.value;
}

function generateRows(count = Number(processCount.value || 0)) {
    if (!Number.isInteger(count) || count < 1 || count > 20) {
        showMessage("Enter a process count from 1 to 20.");
        return;
    }
    processBody.innerHTML = "";
    for (let i = 1; i <= count; i++) {
        const row = document.createElement("tr");
        row.innerHTML = `
            <td><input class="pid" type="number" min="1" value="${i}"></td>
            <td><input class="arrival" type="number" min="0" value="0"></td>
            <td><input class="burst" type="number" min="1" value="1"></td>
            <td><input class="priority" type="number" min="0" value="1"></td>
        `;
        processBody.appendChild(row);
    }
    showMessage("");
}

function loadSampleData() {
    const sample = [
        { pid: 1, arrivalTime: 0, burstTime: 7, priority: 2 },
        { pid: 2, arrivalTime: 2, burstTime: 4, priority: 1 },
        { pid: 3, arrivalTime: 4, burstTime: 1, priority: 3 },
        { pid: 4, arrivalTime: 5, burstTime: 4, priority: 2 },
        { pid: 5, arrivalTime: 6, burstTime: 6, priority: 4 }
    ];
    processCount.value = sample.length;
    generateRows(sample.length);
    [...processBody.querySelectorAll("tr")].forEach((row, index) => {
        row.querySelector(".pid").value = sample[index].pid;
        row.querySelector(".arrival").value = sample[index].arrivalTime;
        row.querySelector(".burst").value = sample[index].burstTime;
        row.querySelector(".priority").value = sample[index].priority;
    });
    timeQuantum.value = 3;
    showMessage("Sample data loaded.", false);
}

function readProcesses() {
    const rows = [...processBody.querySelectorAll("tr")];
    if (!rows.length) throw new Error("Generate the process table first.");

    const seen = new Set();
    return rows.map((row) => {
        const pid = Number(row.querySelector(".pid").value);
        const arrivalTime = Number(row.querySelector(".arrival").value);
        const burstTime = Number(row.querySelector(".burst").value);
        const priority = Number(row.querySelector(".priority").value);

        if (!Number.isInteger(pid) || pid <= 0) throw new Error("PID must be a positive integer.");
        if (seen.has(pid)) throw new Error("PID values must be unique.");
        if (!Number.isInteger(arrivalTime) || arrivalTime < 0) throw new Error("Arrival Time must be 0 or greater.");
        if (!Number.isInteger(burstTime) || burstTime <= 0) throw new Error("Burst Time must be greater than 0.");
        if (!Number.isInteger(priority) || priority < 0) throw new Error("Priority must be 0 or greater.");

        seen.add(pid);
        return { pid, arrivalTime, burstTime, priority };
    });
}

function validateQuantum() {
    const quantum = Number(timeQuantum.value);
    if (algorithmSelect.value === "RR" && (!Number.isInteger(quantum) || quantum <= 0)) {
        throw new Error("Time Quantum must be greater than 0.");
    }
    return quantum;
}

async function runSimulation() {
    try {
        showMessage("");
        setStatus("Running");
        runBtn.disabled = true;
        runSpinner.classList.remove("hidden");
        const payload = {
            algorithm: algorithmSelect.value,
            timeQuantum: validateQuantum(),
            processes: readProcesses()
        };

        const response = await fetch("/simulate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Simulation failed.");
        renderResults(data);
        setStatus("Completed");
        showMessage("Simulation completed.", false);
    } catch (error) {
        setStatus("Check Input");
        showMessage(error.message);
    } finally {
        runBtn.disabled = false;
        runSpinner.classList.add("hidden");
    }
}

function renderResults(data) {
    document.getElementById("avgWaiting").textContent = Number(data.averages.waitingTime).toFixed(2);
    document.getElementById("avgTurnaround").textContent = Number(data.averages.turnaroundTime).toFixed(2);
    document.getElementById("cpuUtil").textContent = `${Number(data.averages.cpuUtilization).toFixed(2)}%`;
    document.getElementById("throughput").textContent = Number(data.averages.throughput).toFixed(2);

    resultBody.innerHTML = "";
    resultBody.classList.remove("fade-in");
    data.processes.forEach((process) => {
        const row = document.createElement("tr");
        row.innerHTML = `
            <td>P${process.pid}</td>
            <td>${process.arrivalTime}</td>
            <td>${process.burstTime}</td>
            <td>${process.priority}</td>
            <td>${process.completionTime}</td>
            <td>${process.waitingTime}</td>
            <td>${process.turnaroundTime}</td>
        `;
        resultBody.appendChild(row);
    });
    requestAnimationFrame(() => resultBody.classList.add("fade-in"));

    renderGantt(data.gantt, data.processes);
}

function renderGantt(segments, processes = []) {
    ganttChart.classList.remove("empty-chart");
    ganttChart.innerHTML = "";
    ganttChart.classList.remove("fade-in");
    renderLegend(processes);
    const longest = Math.max(...segments.map((segment) => segment.end - segment.start), 1);

    segments.forEach((segment) => {
        const duration = segment.end - segment.start;
        const block = document.createElement("div");
        block.className = `gantt-block ${segment.pid === 0 ? "idle" : ""}`;
        block.style.minWidth = `${Math.max(90, duration * (longest > 6 ? 34 : 46))}px`;
        block.style.background = processColor(segment.pid);
        block.innerHTML = `
            <span>${segment.label}</span>
            <span class="times"><em>${segment.start}</em><em>${segment.end}</em></span>
        `;
        
        // Enhanced tooltip with better formatting
        const tooltipText = `Process ID: ${segment.label}
Start Time: ${segment.start}
End Time: ${segment.end}
Burst Time: ${duration}`;
        
        block.title = tooltipText;
        block.setAttribute("data-tooltip", tooltipText);
        
        // Add hover effects for better UX
        block.addEventListener("mouseenter", function() {
            this.style.zIndex = "10";
        });
        
        block.addEventListener("mouseleave", function() {
            this.style.zIndex = "1";
        });
        
        ganttChart.appendChild(block);
    });
    requestAnimationFrame(() => ganttChart.classList.add("fade-in"));
}

function processColor(pid) {
    return pid === 0 ? "#64748b" : colors[(pid - 1 + colors.length) % colors.length];
}

function renderLegend(processes) {
    if (!ganttLegend) return;
    const pids = [...new Set(processes.map((process) => process.pid))];
    ganttLegend.innerHTML = pids.map((pid) => `
        <span class="legend-item">
            <span class="legend-swatch" style="background:${processColor(pid)}"></span>
            P${pid}
        </span>
    `).join("");
}

function resetAll() {
    processCount.value = 5;
    algorithmSelect.value = "FCFS";
    timeQuantum.value = 2;
    toggleQuantum();
    generateRows(5);
    resultBody.innerHTML = `<tr><td colspan="7" class="empty">Run a simulation to view results.</td></tr>`;
    ganttChart.className = "gantt-chart empty-chart";
    ganttChart.textContent = "Run a simulation to generate the timeline.";
    if (ganttLegend) ganttLegend.innerHTML = "";
    document.getElementById("avgWaiting").textContent = "0.00";
    document.getElementById("avgTurnaround").textContent = "0.00";
    document.getElementById("cpuUtil").textContent = "0.00%";
    document.getElementById("throughput").textContent = "0.00";
    setStatus("Ready");
    showMessage("");
}

algorithmSelect.addEventListener("change", toggleQuantum);
algorithmSelect.addEventListener("change", updateAlgorithmDescription);
document.getElementById("generateBtn").addEventListener("click", () => generateRows());
document.getElementById("runBtn").addEventListener("click", runSimulation);
document.getElementById("sampleBtn").addEventListener("click", loadSampleData);
document.getElementById("resetBtn").addEventListener("click", resetAll);

resetAll();
updateAlgorithmDescription();

/* Previous experimental feature layer disabled to keep the workflow simple. */
if (false) (() => {
    const $ = (id) => document.getElementById(id);
    const palette = ["#3b82f6", "#22c55e", "#f97316", "#8b5cf6", "#06b6d4", "#ef4444", "#eab308", "#14b8a6", "#f43f5e", "#6366f1"];
    const algos = ["FCFS", "SJF_NP", "SJF_P", "PRIORITY_NP", "PRIORITY_P", "RR"];
    const algoNames = {
        FCFS: "FCFS",
        SJF_NP: "SJF Non Preemptive",
        SJF_P: "SJF Preemptive",
        PRIORITY_NP: "Priority Non Preemptive",
        PRIORITY_P: "Priority Preemptive",
        RR: "Round Robin"
    };
    const info = {
        FCFS: ["First Come First Serve executes processes by arrival time.", "Simple and fair by order, but may cause convoy effect.", "O(n log n)"],
        SJF_NP: ["Shortest Job First picks the available process with minimum burst time.", "Usually lowers average waiting time, but long jobs may wait.", "O(n^2)"],
        SJF_P: ["Shortest Remaining Time First always runs the shortest remaining process.", "Great for short jobs, but can cause more context switches.", "O(total time x n)"],
        PRIORITY_NP: ["Priority scheduling runs the highest priority ready process.", "Good for important work, but low priority work may starve.", "O(n^2)"],
        PRIORITY_P: ["Preemptive priority scheduling can interrupt lower priority work.", "Useful for urgent tasks, with higher switching overhead.", "O(total time x n)"],
        RR: ["Round Robin shares CPU using a fixed time quantum.", "Responsive and fair for time-sharing systems.", "O(number of slices)"]
    };

    let premiumResult = null;
    let premiumPayload = null;
    let premiumStep = 0;
    let premiumTimer = null;
    let premiumZoom = 46;
    let premiumCharts = {};

    function setStatusText(text) {
        const pill = document.querySelector(".status-pill");
        if (pill) pill.textContent = text;
    }

    function updateDateTime() {
        const node = $("dateTime");
        if (!node) return;
        node.textContent = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium" });
    }

    function colorFor(pid) {
        return pid === 0 ? "#64748b" : palette[(pid - 1 + palette.length) % palette.length];
    }

    function updateAlgorithmInfo() {
        const key = $("algorithm").value;
        const data = info[key];
        if ($("algorithmDescription")) $("algorithmDescription").textContent = data[0];
        if ($("algorithmTooltip")) $("algorithmTooltip").textContent = `${data[0]} ${data[1]}`;
        if ($("eduTitle")) $("eduTitle").textContent = algoNames[key];
        if ($("educationContent")) {
            $("educationContent").innerHTML = `
                <ul>
                    <li><strong>Definition:</strong> ${data[0]}</li>
                    <li><strong>Advantages / Disadvantages:</strong> ${data[1]}</li>
                    <li><strong>Time Complexity:</strong> ${data[2]}</li>
                    <li><strong>Real-world Uses:</strong> Operating system CPU dispatching, batch jobs, interactive systems, and process management demos.</li>
                    <li><strong>Example:</strong> Load sample data and compare the generated Gantt chart.</li>
                </ul>
            `;
        }
    }

    function renderTheory() {
        if (!$("theoryBody")) return;
        const rows = [
            ["FCFS", "No", "No", "No", "Low", "Simple but convoy effect", "O(n log n)"],
            ["SJF NP", "No", "No", "No", "Medium", "Good average waiting", "O(n^2)"],
            ["SJF P", "Yes", "No", "No", "High", "Excellent for short jobs", "O(t x n)"],
            ["Priority NP", "No", "Yes", "No", "High", "Priority-sensitive", "O(n^2)"],
            ["Priority P", "Yes", "Yes", "No", "High", "Best for urgent tasks", "O(t x n)"],
            ["Round Robin", "Yes", "No", "Yes", "Low", "Good responsiveness", "O(slices)"]
        ];
        $("theoryBody").innerHTML = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("");
    }

    function makeRow(p) {
        const row = document.createElement("tr");
        row.innerHTML = `
            <td><input class="pid" type="number" min="1" value="${p.pid}"></td>
            <td><input class="arrival" type="number" min="0" value="${p.arrivalTime}"></td>
            <td><input class="burst" type="number" min="1" value="${p.burstTime}"></td>
            <td><input class="priority" type="number" min="0" value="${p.priority}"></td>
            <td><div class="row-actions"><button type="button" data-act="dup">D</button><button type="button" data-act="del">X</button></div></td>
        `;
        row.querySelector('[data-act="del"]').addEventListener("click", () => {
            row.remove();
            $("processCount").value = document.querySelectorAll("#processBody tr").length;
        });
        row.querySelector('[data-act="dup"]').addEventListener("click", () => {
            const next = Math.max(0, ...looseProcesses().map((x) => x.pid || 0)) + 1;
            row.after(makeRow({
                pid: next,
                arrivalTime: Number(row.querySelector(".arrival").value || 0),
                burstTime: Number(row.querySelector(".burst").value || 1),
                priority: Number(row.querySelector(".priority").value || 1)
            }));
            $("processCount").value = document.querySelectorAll("#processBody tr").length;
        });
        row.querySelectorAll("input").forEach((input) => input.addEventListener("input", validateInputs));
        return row;
    }

    function premiumGenerate(count = Number($("processCount").value || 0)) {
        if (!Number.isInteger(count) || count < 1 || count > 20) {
            showMessage("Enter a process count from 1 to 20.");
            return;
        }
        processBody.innerHTML = "";
        for (let i = 1; i <= count; i++) processBody.appendChild(makeRow({ pid: i, arrivalTime: 0, burstTime: 1, priority: 1 }));
        showMessage("");
    }

    function loadRows(rows) {
        processBody.innerHTML = "";
        rows.forEach((row) => processBody.appendChild(makeRow(row)));
        $("processCount").value = rows.length;
    }

    function premiumSample() {
        loadRows([
            { pid: 1, arrivalTime: 0, burstTime: 7, priority: 2 },
            { pid: 2, arrivalTime: 2, burstTime: 4, priority: 1 },
            { pid: 3, arrivalTime: 4, burstTime: 1, priority: 3 },
            { pid: 4, arrivalTime: 5, burstTime: 4, priority: 2 },
            { pid: 5, arrivalTime: 6, burstTime: 6, priority: 4 }
        ]);
        $("timeQuantum").value = 3;
        showMessage("Sample data loaded.", false);
    }

    function premiumRandom() {
        const count = Math.min(Math.max(Number($("processCount").value || 5), 1), 12);
        loadRows(Array.from({ length: count }, (_, index) => ({
            pid: index + 1,
            arrivalTime: Math.floor(Math.random() * 8),
            burstTime: Math.floor(Math.random() * 8) + 1,
            priority: Math.floor(Math.random() * 5) + 1
        })));
        showMessage("Random process data generated.", false);
    }

    function looseProcesses() {
        return [...document.querySelectorAll("#processBody tr")].map((row) => ({
            pid: Number(row.querySelector(".pid").value),
            arrivalTime: Number(row.querySelector(".arrival").value),
            burstTime: Number(row.querySelector(".burst").value),
            priority: Number(row.querySelector(".priority").value)
        }));
    }

    function validateInputs() {
        let ok = true;
        const seen = new Set();
        [...document.querySelectorAll("#processBody tr")].forEach((row) => {
            const fields = {
                pid: row.querySelector(".pid"),
                arrival: row.querySelector(".arrival"),
                burst: row.querySelector(".burst"),
                priority: row.querySelector(".priority")
            };
            const pid = Number(fields.pid.value);
            const invalid = {
                pid: !Number.isInteger(pid) || pid <= 0 || seen.has(pid),
                arrival: !Number.isInteger(Number(fields.arrival.value)) || Number(fields.arrival.value) < 0,
                burst: !Number.isInteger(Number(fields.burst.value)) || Number(fields.burst.value) <= 0,
                priority: !Number.isInteger(Number(fields.priority.value)) || Number(fields.priority.value) < 0
            };
            Object.keys(invalid).forEach((key) => fields[key].classList.toggle("invalid", invalid[key]));
            if (Object.values(invalid).some(Boolean)) ok = false;
            seen.add(pid);
        });
        return ok;
    }

    function premiumReadProcesses() {
        if (!document.querySelectorAll("#processBody tr").length) throw new Error("Generate the process table first.");
        if (!validateInputs()) throw new Error("Fix highlighted invalid inputs.");
        return looseProcesses();
    }

    async function api(payload) {
        const response = await fetch("/simulate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Simulation failed.");
        return data;
    }

    function disableButtons(disabled) {
        document.querySelectorAll("button").forEach((btn) => {
            if (!["pauseBtn", "nextStepBtn", "prevStepBtn"].includes(btn.id)) btn.disabled = disabled;
        });
    }

    async function premiumRun() {
        try {
            showMessage("");
            setStatusText("Running");
            disableButtons(true);
            const quantum = Number($("timeQuantum").value);
            if ($("algorithm").value === "RR" && (!Number.isInteger(quantum) || quantum <= 0)) throw new Error("Time Quantum must be greater than 0.");
            premiumPayload = { algorithm: $("algorithm").value, timeQuantum: quantum, processes: premiumReadProcesses() };
            premiumResult = await api(premiumPayload);
            renderResults(premiumResult);
            renderPremiumDashboard(premiumResult, premiumPayload.processes);
            renderPremiumGantt();
            resetStates();
            setStep(0);
            setStatusText("Completed");
            showMessage("Simulation completed.", false);
        } catch (error) {
            setStatusText("Check Input");
            showMessage(error.message);
        } finally {
            disableButtons(false);
        }
    }

    function renderPremiumDashboard(data, input) {
        const idle = data.gantt.filter((g) => g.pid === 0).reduce((sum, g) => sum + g.end - g.start, 0);
        const working = data.gantt.filter((g) => g.pid !== 0);
        const switches = working.reduce((count, item, index) => index > 0 && working[index - 1].pid !== item.pid ? count + 1 : count, 0);
        const totalCpu = input.reduce((sum, p) => sum + p.burstTime, 0);
        const response = data.processes.reduce((sum, p) => {
            const first = data.gantt.find((g) => g.pid === p.pid);
            return sum + (first ? first.start - p.arrivalTime : 0);
        }, 0) / data.processes.length;
        $("avgWaiting").textContent = Number(data.averages.waitingTime).toFixed(2);
        $("avgTurnaround").textContent = Number(data.averages.turnaroundTime).toFixed(2);
        $("cpuUtil").textContent = `${Number(data.averages.cpuUtilization).toFixed(2)}%`;
        $("throughput").textContent = Number(data.averages.throughput).toFixed(2);
        if ($("contextSwitches")) $("contextSwitches").textContent = switches;
        if ($("idleTime")) $("idleTime").textContent = idle;
        if ($("totalCpuTime")) $("totalCpuTime").textContent = totalCpu;
        if ($("avgResponse")) $("avgResponse").textContent = response.toFixed(2);
    }

    function renderPremiumGantt() {
        const data = premiumResult;
        ganttChart.classList.remove("empty-chart");
        ganttChart.innerHTML = "";
        if ($("ganttLegend")) {
            $("ganttLegend").innerHTML = [...new Set(data.processes.map((p) => p.pid))].map((pid) =>
                `<span class="legend-item"><span class="legend-swatch" style="background:${colorFor(pid)}"></span>P${pid}</span>`
            ).join("");
        }
        data.gantt.forEach((seg, index) => {
            const process = data.processes.find((p) => p.pid === seg.pid);
            const block = document.createElement("div");
            block.className = `gantt-block ${seg.pid === 0 ? "idle" : ""}`;
            block.dataset.step = index;
            block.style.background = colorFor(seg.pid);
            block.style.minWidth = `${Math.max(90, (seg.end - seg.start) * premiumZoom)}px`;
            block.title = `${seg.label}: Start ${seg.start}, End ${seg.end}, Burst ${seg.end - seg.start}${process ? `, Waiting ${process.waitingTime}` : ""}`;
            block.innerHTML = `<span>${seg.label}</span><span class="times"><em>${seg.start}</em><em>${seg.end}</em></span>`;
            ganttChart.appendChild(block);
        });
        if ($("timeline")) {
            const max = Math.max(...data.gantt.map((g) => g.end), 0);
            $("timeline").innerHTML = Array.from({ length: max + 1 }, (_, i) => `<span class="tick" style="min-width:${premiumZoom}px">${i}</span>`).join("");
        }
    }

    function token(pid) {
        const el = document.createElement("span");
        el.className = "process-token";
        el.style.borderColor = colorFor(pid);
        el.textContent = `P${pid}`;
        return el;
    }

    function resetStates() {
        clearInterval(premiumTimer);
        premiumStep = 0;
        ["stateNew", "stateReady", "stateRunning", "stateCompleted"].forEach((id) => {
            if ($(id)) $(id).innerHTML = "";
        });
        if (!premiumResult || !$("stateNew")) return;
        premiumResult.processes.forEach((p) => $("stateNew").appendChild(token(p.pid)));
    }

    function setStep(index) {
        if (!premiumResult) return;
        premiumStep = Math.max(0, Math.min(index, premiumResult.gantt.length - 1));
        const seg = premiumResult.gantt[premiumStep];
        ["stateNew", "stateReady", "stateRunning", "stateCompleted"].forEach((id) => $(id).innerHTML = "");
        premiumResult.processes.forEach((p) => {
            const last = premiumResult.gantt.map((g, i) => ({ ...g, i })).filter((g) => g.pid === p.pid).pop();
            if (last && last.i < premiumStep) $("stateCompleted").appendChild(token(p.pid));
            else if (seg.pid === p.pid) $("stateRunning").appendChild(token(p.pid));
            else if (p.arrivalTime <= seg.start) $("stateReady").appendChild(token(p.pid));
            else $("stateNew").appendChild(token(p.pid));
        });
        document.querySelectorAll(".gantt-block").forEach((block) => block.classList.toggle("active", Number(block.dataset.step) === premiumStep));
    }

    function play() {
        if (!premiumResult) return;
        clearInterval(premiumTimer);
        premiumTimer = setInterval(() => {
            setStep(premiumStep + 1);
            if (premiumStep >= premiumResult.gantt.length - 1) clearInterval(premiumTimer);
        }, 700);
    }

    async function premiumCompare() {
        try {
            const base = { timeQuantum: Number($("timeQuantum").value), processes: premiumReadProcesses() };
            setStatusText("Comparing");
            disableButtons(true);
            const rows = [];
            for (const algorithm of algos) rows.push({ algorithm, data: await api({ ...base, algorithm }) });
            const best = Math.min(...rows.map((row) => row.data.averages.waitingTime));
            $("comparisonBody").innerHTML = rows.map((row) => `
                <tr class="${row.data.averages.waitingTime === best ? "best-row" : ""}">
                    <td>${algoNames[row.algorithm]}</td>
                    <td>${Number(row.data.averages.waitingTime).toFixed(2)}</td>
                    <td>${Number(row.data.averages.turnaroundTime).toFixed(2)}</td>
                    <td>${Number(row.data.averages.cpuUtilization).toFixed(2)}%</td>
                    <td>${Number(row.data.averages.throughput).toFixed(2)}</td>
                    <td>${row.data.averages.waitingTime === best ? "Best" : "-"}</td>
                </tr>
            `).join("");
            renderCharts(rows);
            setStatusText("Compared");
        } catch (error) {
            showMessage(error.message);
            setStatusText("Check Input");
        } finally {
            disableButtons(false);
        }
    }

    function renderCharts(rows) {
        if (!window.Chart) return;
        const labels = rows.map((row) => algoNames[row.algorithm]);
        makeChart("waitingChart", "bar", labels, rows.map((row) => row.data.averages.waitingTime), "Average Waiting Time");
        makeChart("turnaroundChart", "bar", labels, rows.map((row) => row.data.averages.turnaroundTime), "Average Turnaround Time");
        const source = premiumResult || rows[0].data;
        const busy = source.processes.reduce((sum, p) => sum + p.burstTime, 0);
        const idle = source.gantt.filter((g) => g.pid === 0).reduce((sum, g) => sum + g.end - g.start, 0);
        makeChart("cpuChart", "pie", ["Busy CPU Time", "Idle Time"], [busy, idle], "CPU Time vs Idle Time");
    }

    function makeChart(id, type, labels, values, title) {
        if (!$(id)) return;
        if (premiumCharts[id]) premiumCharts[id].destroy();
        premiumCharts[id] = new Chart($(id), {
            type,
            data: { labels, datasets: [{ label: title, data: values, backgroundColor: palette }] },
            options: {
                plugins: {
                    legend: { labels: { color: "#cbd5e1" } },
                    title: { display: true, text: title, color: "#e5edf7" }
                },
                scales: type === "pie" ? {} : {
                    x: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.12)" } },
                    y: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.12)" } }
                }
            }
        });
    }

    function downloadText(name, text, type) {
        const blob = new Blob([text], { type });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        URL.revokeObjectURL(a.href);
    }

    function csv() {
        if (!premiumResult) return showMessage("Run a simulation first.");
        const rows = [["PID", "Arrival", "Burst", "Priority", "Completion", "Waiting", "Turnaround"]];
        premiumResult.processes.forEach((p) => rows.push([p.pid, p.arrivalTime, p.burstTime, p.priority, p.completionTime, p.waitingTime, p.turnaroundTime]));
        downloadText("cpu-scheduling-results.csv", rows.map((row) => row.join(",")).join("\n"), "text/csv");
    }

    function report() {
        if (!premiumResult) return showMessage("Run a simulation first.");
        downloadText("cpu-scheduling-report.txt", `CPU Scheduling Simulator Report\nAlgorithm: ${algoNames[premiumPayload.algorithm]}\nAverage Waiting Time: ${premiumResult.averages.waitingTime}\nAverage Turnaround Time: ${premiumResult.averages.turnaroundTime}\nCPU Utilization: ${premiumResult.averages.cpuUtilization}%\nThroughput: ${premiumResult.averages.throughput}\n\nUse Print and select Save as PDF for PDF output.`, "text/plain");
    }

    function intercept(id, fn) {
        const node = $(id);
        if (!node) return;
        node.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            fn();
        }, true);
    }

    intercept("generateBtn", () => premiumGenerate());
    intercept("sampleBtn", premiumSample);
    intercept("randomBtn", premiumRandom);
    intercept("addProcessBtn", () => {
        const next = Math.max(0, ...looseProcesses().map((x) => x.pid || 0)) + 1;
        processBody.appendChild(makeRow({ pid: next, arrivalTime: 0, burstTime: 1, priority: 1 }));
        $("processCount").value = document.querySelectorAll("#processBody tr").length;
    });
    intercept("runBtn", premiumRun);
    intercept("resetBtn", () => {
        premiumResult = null;
        premiumPayload = null;
        processCount.value = 5;
        algorithmSelect.value = "FCFS";
        timeQuantum.value = 2;
        toggleQuantum();
        premiumGenerate(5);
        resultBody.innerHTML = `<tr><td colspan="7" class="empty">Run a simulation to view results.</td></tr>`;
        ganttChart.className = "gantt-chart empty-chart";
        ganttChart.textContent = "Run a simulation to generate the timeline.";
        if ($("ganttLegend")) $("ganttLegend").innerHTML = "";
        if ($("timeline")) $("timeline").innerHTML = "";
        if ($("comparisonBody")) $("comparisonBody").innerHTML = `<tr><td colspan="6" class="empty">Run comparison to view algorithm ranking.</td></tr>`;
        ["avgWaiting", "avgTurnaround", "throughput", "avgResponse"].forEach((id) => { if ($(id)) $(id).textContent = "0.00"; });
        ["contextSwitches", "idleTime", "totalCpuTime"].forEach((id) => { if ($(id)) $(id).textContent = "0"; });
        $("cpuUtil").textContent = "0.00%";
        resetStates();
        setStatusText("Ready");
        showMessage("");
    });
    intercept("zoomInBtn", () => { premiumZoom += 10; if (premiumResult) renderPremiumGantt(); });
    intercept("zoomOutBtn", () => { premiumZoom = Math.max(24, premiumZoom - 10); if (premiumResult) renderPremiumGantt(); });
    intercept("playBtn", play);
    intercept("pauseBtn", () => clearInterval(premiumTimer));
    intercept("nextStepBtn", () => setStep(premiumStep + 1));
    intercept("prevStepBtn", () => setStep(premiumStep - 1));
    intercept("restartBtn", () => { resetStates(); setStep(0); });
    intercept("compareBtn", premiumCompare);
    intercept("csvBtn", csv);
    intercept("pdfBtn", report);
    intercept("printBtn", () => window.print());

    $("algorithm").addEventListener("change", updateAlgorithmInfo);
    $("algorithmInfo")?.addEventListener("click", () => $("algorithmTooltip").classList.toggle("visible"));
    setInterval(updateDateTime, 1000);
    updateDateTime();
    renderTheory();
    updateAlgorithmInfo();
    premiumGenerate(5);
})();
