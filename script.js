document.addEventListener('DOMContentLoaded', () => {
    // Scroll Reveal Animations
    const observerOptions = {
        root: null,
        rootMargin: '0px',
        threshold: 0.15
    };

    const observer = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                observer.unobserve(entry.target); // Only animate once
            }
        });
    }, observerOptions);

    document.querySelectorAll('.slide-in').forEach(element => {
        observer.observe(element);
    });

    // Handle Smooth Scrolling for Navbar Links
    // UI Elements
    const loginBtn = document.getElementById('loginBtn');
    const loginModal = document.getElementById('loginModal');
    const closeBtn = document.querySelector('.close-btn');
    const loginForm = document.getElementById('loginForm');
    const loginMessage = document.getElementById('loginMessage');
    const generateBtn = document.getElementById('generateBtn');
    const compressBtn = document.getElementById('compressBtn');
    const customDataInput = document.getElementById('customDataInput');
    const inputError = document.getElementById('inputError');
    const sensorChartCtx = document.getElementById('sensorChart').getContext('2d');

    // Chart Initialization
    let chart;
    function initChart(originalData = [], reconstructedData = []) {
        if (chart) chart.destroy();
        const labels = Array.from({ length: originalData.length }, (_, i) => i);
        chart = new Chart(sensorChartCtx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Original Signal (Sensor Data)',
                        data: originalData,
                        borderColor: '#007bff',
                        backgroundColor: 'rgba(0, 123, 255, 0.1)',
                        borderWidth: 2,
                        tension: 0.4
                    },
                    {
                        label: 'Reconstructed (VAE Output)',
                        data: reconstructedData,
                        borderColor: '#28a745',
                        backgroundColor: 'transparent',
                        borderWidth: 2,
                        borderDash: [5, 5],
                        tension: 0.4
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { beginAtZero: false }
                }
            }
        });
    }

    // Auth State Handling
    function updateAuthState() {
        const username = localStorage.getItem('username');
        if (username) {
            loginBtn.textContent = `Welcome, ${username} | Logout`;
            loginBtn.onclick = () => {
                // To clear HttpOnly cookie, we need a backend logout or just expire it
                document.cookie = "auth_token=; Max-Age=0; path=/;";
                localStorage.clear();
                window.location.href = "/auth";
            };
        } else {
            loginBtn.textContent = 'Login';
            loginBtn.onclick = (e) => {
                e.preventDefault();
                loginModal.style.display = 'block';
            };
        }
    }

    // Modal Events
    if (closeBtn) {
        closeBtn.onclick = () => loginModal.style.display = 'none';
    }
    window.onclick = (event) => {
        if (event.target == loginModal) loginModal.style.display = 'none';
    };

    // Login Form Submission
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('username').value;
            const password = document.getElementById('password').value;

            try {
                const response = await fetch('/api/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });
                const data = await response.json();
                if (data.success) {
                    localStorage.setItem('token', data.token);
                    localStorage.setItem('username', data.username);
                    loginMessage.className = 'text-center mt-1 text-success';
                    loginMessage.textContent = 'Login Successful!';
                    loginMessage.style.display = 'block';
                    setTimeout(() => {
                        loginModal.style.display = 'none';
                        updateAuthState();
                    }, 1000);
                } else {
                    loginMessage.className = 'text-center mt-1 text-danger';
                    loginMessage.textContent = data.message;
                    loginMessage.style.display = 'block';
                }
            } catch (err) {
                loginMessage.textContent = 'Error connecting to server.';
                loginMessage.style.display = 'block';
            }
        });
    }

    // Data Generation
    generateBtn.onclick = () => {
        const data = [];
        for (let i = 0; i < 50; i++) {
            const val = Math.sin(i / 5) + (Math.random() - 0.5) * 0.5;
            data.push(Number(val.toFixed(3)));
        }
        initChart(data);
    };

    // Compression logic
    compressBtn.onclick = async () => {
        const inputStr = customDataInput.value;
        const dataPoints = inputStr.split(',').map(v => parseFloat(v.trim())).filter(v => !isNaN(v));

        if (dataPoints.length === 0) {
            inputError.style.display = 'block';
            return;
        }
        inputError.style.display = 'none';

        try {
            const response = await fetch('/api/compress', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dataPoints })
            });
            const result = await response.json();
            initChart(result.original, result.reconstructed);
            console.log('Reconstruction Loss:', result.loss);
        } catch (err) {
            console.error('Compression failed:', err);
        }
    };

    // Live Monitor Initialization
    const liveMonitorCtx = document.getElementById('liveMonitorChart').getContext('2d');
    const startStreamBtn = document.getElementById('startStream');
    const stopStreamBtn = document.getElementById('stopStream');
    const injectAnomalyBtn = document.getElementById('injectAnomaly');
    const systemStatus = document.getElementById('systemStatus');
    const liveLossText = document.getElementById('liveLoss');

    let liveChart;
    let streamInterval;
    let isAnomalyInjected = false;
    let liveDataPoints = [];
    let liveReconstructedPoints = [];
    const maxDataPoints = 40;

    // Anomaly tracking variables
    const anomalyThreshold = 0.3; 
    let currentAnomalyState = false;
    let currentAnomalyMaxLoss = 0;
    const anomalyLogTableBody = document.querySelector('#anomalyLogTable tbody');

    function addAnomalyToLog(maxLoss) {
        const emptyRow = anomalyLogTableBody.querySelector('.empty-row');
        if (emptyRow) emptyRow.remove();

        const row = document.createElement('tr');
        const timeStr = new Date().toLocaleTimeString();
        
        let severity = 'Low';
        let color = '#ffc107'; // warning yellow
        if (maxLoss > 2.0) {
            severity = 'Critical';
            color = '#dc3545'; // danger red
        } else if (maxLoss > 1.2) {
            severity = 'High';
            color = '#fd7e14'; // orange
        } else if (maxLoss > 0.9) {
            severity = 'Medium';
            color = '#ffc107';
        }

        row.innerHTML = `
            <td>${timeStr}</td>
            <td>Live Stream</td>
            <td>${maxLoss.toFixed(4)}</td>
            <td style="color: ${color}; font-weight: bold;">${severity}</td>
        `;
        anomalyLogTableBody.insertBefore(row, anomalyLogTableBody.firstChild);
    }

    function initLiveChart() {
        liveChart = new Chart(liveMonitorCtx, {
            type: 'line',
            data: {
                labels: Array.from({ length: maxDataPoints }, (_, i) => i),
                datasets: [
                    {
                        label: 'Live Sensor Feed',
                        data: Array(maxDataPoints).fill(null),
                        borderColor: '#00e676',
                        backgroundColor: 'rgba(0, 230, 118, 0.1)',
                        borderWidth: 2,
                        tension: 0.3,
                        pointRadius: 0
                    },
                    {
                        label: 'VAE Reconstruction',
                        data: Array(maxDataPoints).fill(null),
                        borderColor: '#777',
                        borderDash: [5, 5],
                        borderWidth: 1,
                        tension: 0.3,
                        pointRadius: 0
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                scales: {
                    x: { display: false },
                    y: {
                        beginAtZero: false,
                        grid: { color: '#333' },
                        ticks: { color: '#777' }
                    }
                },
                plugins: {
                    legend: { labels: { color: '#eee' } }
                }
            }
        });
    }

    async function processLivePoints(points) {
        try {
            const response = await fetch('/api/compress', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dataPoints: points })
            });
            const result = await response.json();
            return result;
        } catch (err) {
            console.error('Live processing failed:', err);
            return null;
        }
    }

    function updateLiveMonitor() {
        // Generate new point
        const time = Date.now() / 1000;
        let baseVal = Math.sin(time);

        if (isAnomalyInjected) {
            baseVal += (Math.random() > 0.5 ? 2.5 : -2.5) + (Math.random() - 0.5) * 0.5;
        } else {
            baseVal += (Math.random() - 0.5) * 0.2;
        }

        liveDataPoints.push(baseVal);
        if (liveDataPoints.length > maxDataPoints) liveDataPoints.shift();

        // Process through VAE logic (send batch of recent points)
        if (liveDataPoints.length >= 5) {
            const recentPoints = liveDataPoints.slice(-5);
            processLivePoints(recentPoints).then(result => {
                if (result) {
                    const lastRecon = result.reconstructed[result.reconstructed.length - 1];
                    liveReconstructedPoints.push(lastRecon);
                    if (liveReconstructedPoints.length > maxDataPoints) liveReconstructedPoints.shift();

                    const loss = result.loss;
                    liveLossText.textContent = loss.toFixed(4);

                    // Update Status and Log
                    if (loss > anomalyThreshold) {
                        systemStatus.className = 'status-indicator alarm';
                        systemStatus.querySelector('.status-text').textContent = 'ANOMALY DETECTED';
                        
                        // Track max loss during this anomaly event
                        if (loss > currentAnomalyMaxLoss) {
                            currentAnomalyMaxLoss = loss;
                        }

                        if (!currentAnomalyState) {
                            // First time crossing threshold for this event
                            currentAnomalyState = true;
                        }
                    } else {
                        systemStatus.className = 'status-indicator safe';
                        systemStatus.querySelector('.status-text').textContent = 'SYSTEM SECURE';

                        // If we were just in an anomaly state and now we are safe, log the event
                        if (currentAnomalyState) {
                            addAnomalyToLog(currentAnomalyMaxLoss);
                            currentAnomalyState = false;
                            currentAnomalyMaxLoss = 0; // reset
                        }
                    }
                }
            });
        }

        // Update Chart
        liveChart.data.datasets[0].data = [...liveDataPoints];
        liveChart.data.datasets[1].data = [...liveReconstructedPoints];
        liveChart.update('none');
    }

    startStreamBtn.onclick = () => {
        startStreamBtn.disabled = true;
        stopStreamBtn.disabled = false;
        injectAnomalyBtn.disabled = false;
        liveDataPoints = [];
        liveReconstructedPoints = [];
        if (streamInterval) clearInterval(streamInterval);
        streamInterval = setInterval(updateLiveMonitor, 200);
    };

    stopStreamBtn.onclick = () => {
        startStreamBtn.disabled = false;
        stopStreamBtn.disabled = true;
        injectAnomalyBtn.disabled = true;
        clearInterval(streamInterval);
        systemStatus.className = 'status-indicator';
        systemStatus.querySelector('.status-text').textContent = 'SYSTEM STANDBY';
        isAnomalyInjected = false;
    };

    injectAnomalyBtn.onclick = () => {
        isAnomalyInjected = true;
        setTimeout(() => { isAnomalyInjected = false; }, 2000);
    };

    // Initial load
    updateAuthState();
    initChart([0, 0.5, 0.8, 1.0, 0.8, 0.5, 0, -0.5, -0.8, -1.0, -0.8, -0.5, 0]);
    initLiveChart();
});
