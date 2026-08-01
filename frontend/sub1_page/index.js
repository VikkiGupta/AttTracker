// Global variables
let subjectData = null;
let attendanceChart = null;

// Get parameters from URL
const urlParams = new URLSearchParams(window.location.search);
const subjectId = urlParams.get('id');
const subjectName = urlParams.get('name');

// Parse JWT token
function parseToken(token) {
    if (!token) return null;
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    try {
        return JSON.parse(window.atob(base64));
    } catch (e) {
        return null;
    }
}

// Initialize the page
document.addEventListener('DOMContentLoaded', async function() {
    // Show loading state
    const mainContent = document.querySelector('.container');
    const loadingSpinner = document.createElement('div');
    loadingSpinner.className = 'text-center my-5';
    loadingSpinner.innerHTML = `
        <div class="spinner-border text-primary" role="status">
            <span class="visually-hidden">Loading...</span>
        </div>
        <p class="mt-2">Loading subject details...</p>
    `;
    mainContent.prepend(loadingSpinner);
    
    // Check for token
    const token = localStorage.getItem('token');
    if (!token) {
        showAlert('You need to log in to view this page', 'warning');
        setTimeout(() => {
            window.location.href = '../new_signin_signup/index.html';
        }, 2000);
        return;
    }
    
    // If no subject ID or name is provided, redirect to dashboard
    if (!subjectId && !subjectName) {
        showAlert('No subject specified', 'warning');
        setTimeout(() => {
            window.location.href = '../dashboard/dashboard.html';
        }, 2000);
        return;
    }
    
    try {
        // Fetch subject data
        await fetchSubjectData();
        
        // Immediately sync with database to get the latest attendance data
        console.log('Initial database sync starting...');
        const syncResult = await syncAttendanceWithDatabase();
        console.log('Initial database sync result:', syncResult);
        
        // Remove loading spinner
        loadingSpinner.remove();
        
        // Only initialize components if data was loaded successfully
        if (subjectData) {
            initializeCircularProgress();
            initializeAttendanceChart('week');
            
            // Set up event listeners
            document.querySelectorAll('.period-selector .btn').forEach(button => {
                button.addEventListener('click', function() {
                    const period = this.dataset.period;
                    document.querySelectorAll('.period-selector .btn').forEach(btn => {
                        btn.classList.remove('active');
                    });
                    this.classList.add('active');
                    initializeAttendanceChart(period);
                });
            });
        }
    } catch (error) {
        // Remove loading spinner
        loadingSpinner.remove();
        
        console.error('Error initializing page:', error);
        showAlert('Error loading subject details. ' + error.message, 'danger');
    }
});

// Fetch subject data from API
async function fetchSubjectData() {
    try {
        const token = localStorage.getItem('token');
        if (!token) {
            throw new Error('No authentication token found');
        }
        
        let subjectDataResult = null;
        let targetSubjectId = subjectId;
        
        // FIX: Replaced relative URLs with http://localhost:3000
        
        if (!targetSubjectId && subjectName) {
            // First need to get the subject ID by name
            const subjectsResponse = await fetch('http://localhost:3000/api/subjects', {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (!subjectsResponse.ok) {
                throw new Error(`API responded with status: ${subjectsResponse.status}`);
            }
            
            const subjectsData = await subjectsResponse.json();
            const foundSubject = subjectsData.subjects.find(s => s.name === subjectName);
            if (foundSubject) {
                targetSubjectId = foundSubject._id;
            } else {
                throw new Error(`Subject "${subjectName}" not found`);
            }
        }
        
        if (!targetSubjectId) {
            throw new Error('No subject ID available');
        }
        
        try {
            // Fetch complete data
            const response = await fetch(`http://localhost:3000/api/subjects/${targetSubjectId}/complete`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (!response.ok) {
                if (response.status === 401) {
                    localStorage.removeItem('token');
                    window.location.href = '../new_signin_signup/index.html';
                    return;
                }
                if (response.status === 404) {
                    throw new Error('Complete subject endpoint not available');
                }
                throw new Error(`API responded with status: ${response.status}`);
            }
            
            const data = await response.json();
            if (!data.subject) throw new Error('Invalid response format');
            
            subjectDataResult = data.subject;
            console.log('Fetched complete subject data from API:', subjectDataResult);
            
        } catch (completeApiError) {
            console.error('Complete API Error:', completeApiError);
            console.log('Falling back to separate API calls');
            
            // Fallback: Fetch subjects
            const response = await fetch('http://localhost:3000/api/subjects', {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (!response.ok) {
                if (response.status === 401) {
                    localStorage.removeItem('token');
                    window.location.href = '../new_signin_signup/index.html';
                    return;
                }
                throw new Error(`API responded with status: ${response.status}`);
            }
            
            const data = await response.json();
            if (!data.subjects || !Array.isArray(data.subjects)) throw new Error('Invalid response format');
            
            if (subjectId) {
                subjectDataResult = data.subjects.find(s => s._id === subjectId);
            } else if (subjectName) {
                subjectDataResult = data.subjects.find(s => s.name === subjectName);
            }
            
            if (subjectDataResult) {
                try {
                    // Fetch attendance
                    const attendanceResponse = await fetch(`http://localhost:3000/api/attendance/${subjectDataResult._id}`, {
                        method: 'GET',
                        headers: {
                            'Authorization': `Bearer ${token}`,
                            'Content-Type': 'application/json'
                        }
                    });
                    
                    if (attendanceResponse.ok) {
                        const attendanceData = await attendanceResponse.json();
                        if (attendanceData && attendanceData.attendance) {
                            subjectDataResult.attendance = attendanceData.attendance;
                        }
                    }
                    
                    // Fetch stats
                    const statsResponse = await fetch(`http://localhost:3000/api/subjects/${subjectDataResult._id}/stats`, {
                        method: 'GET',
                        headers: {
                            'Authorization': `Bearer ${token}`,
                            'Content-Type': 'application/json'
                        }
                    });
                    
                    if (statsResponse.ok) {
                        const statsData = await statsResponse.json();
                        if (statsData && statsData.stats) {
                            subjectDataResult.stats = statsData.stats;
                        }
                    }
                } catch (additionalDataError) {
                    console.error('Error fetching additional data:', additionalDataError);
                }
            }
        }
        
        if (!subjectDataResult) {
            throw new Error('Subject not found in API');
        }
        
        subjectData = subjectDataResult;
        document.getElementById('subjectTitle').textContent = subjectData.name;
        
        let totalClasses = 0;
        let presentCount = 0;
        let absentCount = 0;
        
        if (subjectData.stats) {
            totalClasses = subjectData.stats.totalClasses || 0;
            presentCount = subjectData.stats.presentCount || 0;
            absentCount = subjectData.stats.absentCount || 0;
        } else if (subjectData.attendance && Array.isArray(subjectData.attendance)) {
            totalClasses = subjectData.attendance.length;
            presentCount = subjectData.attendance.filter(record => record.status === 'present').length;
            absentCount = subjectData.attendance.filter(record => record.status === 'absent').length;
        } else {
            totalClasses = subjectData.totalClass || 0;
            presentCount = subjectData.totalPresent || 0;
            absentCount = totalClasses - presentCount;
        }
        
        document.getElementById('totalClasses').textContent = totalClasses;
        document.getElementById('presentCount').textContent = presentCount;
        document.getElementById('absentCount').textContent = absentCount;
        
        return subjectData;
    } catch (error) {
        console.error('Error fetching subject data:', error);
        const container = document.querySelector('.container');
        if (container) {
            container.innerHTML = `
                <div class="error-container">
                    <i class="bi bi-exclamation-triangle-fill error-icon"></i>
                    <h3>Unable to Load Subject</h3>
                    <p>${error.message || 'There was a problem loading the subject details.'}</p>
                    <div class="d-flex gap-2 justify-content-center">
                        <a href="../dashboard/dashboard.html" class="btn btn-primary">Return to Dashboard</a>
                        <button onclick="location.reload()" class="btn btn-outline-secondary">Try Again</button>
                    </div>
                </div>
            `;
        }
        if (error.message.includes('authentication') || error.message.includes('401')) {
            showAlert('Authentication failed. Redirecting to login...', 'danger');
            setTimeout(() => {
                localStorage.removeItem('token');
                window.location.href = '../new_signin_signup/index.html';
            }, 2000);
        }
        throw error;
    }
}

// Initialize circular progress indicator
function initializeCircularProgress() {
    if (!subjectData) return;
    const attendancePercentage = calculateAttendancePercentage();
    updateAttendanceCircle(attendancePercentage);
}

// Calculate attendance percentage
function calculateAttendancePercentage() {
    if (!subjectData || !subjectData.totalClass || subjectData.totalClass === 0) {
        return 0;
    }
    const presentCount = subjectData.totalPresent || 0;
    const percentage = (presentCount / subjectData.totalClass) * 100;
    return Math.round(percentage);
}

// Initialize attendance chart
function initializeAttendanceChart(period) {
    const ctx = document.getElementById('attendanceChart').getContext('2d');
    if (attendanceChart) {
        attendanceChart.destroy();
    }
    const { labels, presentData, absentData } = generateChartData(period);
    
    attendanceChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Present',
                    data: presentData,
                    backgroundColor: '#28a745',
                    borderColor: '#28a745',
                    borderWidth: 1
                },
                {
                    label: 'Absent',
                    data: absentData,
                    backgroundColor: '#dc3545',
                    borderColor: '#dc3545',
                    borderWidth: 1
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'top' } },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { maxRotation: 45, minRotation: 45, font: { size: 11 } }
                },
                y: {
                    beginAtZero: true,
                    suggestedMax: Math.max(...presentData, ...absentData, 1),
                    ticks: { stepSize: calculateStepSize(presentData, absentData), precision: 0 }
                }
            }
        }
    });
}

function calculateStepSize(presentData, absentData) {
    const maxValue = Math.max(...presentData, ...absentData, 1);
    if (maxValue <= 5) return 1;
    if (maxValue <= 20) return 2;
    if (maxValue <= 50) return 5;
    return Math.ceil(maxValue / 10);
}

function generateChartData(period) {
    let labels = [];
    let presentData = [];
    let absentData = [];
    let attendanceRecords = [];
    
    if (subjectData) {
        if (subjectData.attendance && Array.isArray(subjectData.attendance)) {
            attendanceRecords = subjectData.attendance;
        } else if (subjectData.stats && subjectData.stats.totalClasses > 0) {
            if (!attendanceRecords.length && subjectData.stats.absentCount > 0) {
                attendanceRecords = [{
                    date: new Date().toISOString().split('T')[0],
                    status: 'absent'
                }];
            }
        }
        
        if (attendanceRecords.length > 0) {
            const normalizeDate = (dateString) => {
                try {
                    return new Date(dateString).toISOString().split('T')[0];
                } catch (e) {
                    return dateString;
                }
            };
            attendanceRecords = attendanceRecords.map(record => {
                if (record.date) {
                    return { ...record, date: normalizeDate(record.date) };
                }
                return record;
            });
        }
    }
    
    const presentCount = parseInt(document.getElementById('presentCount').textContent) || 0;
    const absentCount = parseInt(document.getElementById('absentCount').textContent) || 0;
    const totalClasses = parseInt(document.getElementById('totalClasses').textContent) || 0;
    
    const hasAttendanceData = attendanceRecords.length > 0 || totalClasses > 0;
    
    if (!hasAttendanceData) {
        if (totalClasses === 0) {
            showAlert('No attendance data available. Please mark attendance first.', 'warning');
        }
        
        if (period === 'week') {
            const today = new Date();
            const currentDay = today.getDay();
            const startDate = new Date(today);
            startDate.setDate(today.getDate() - (currentDay === 0 ? 6 : currentDay - 1));
            for (let i = 0; i < 7; i++) {
                const date = new Date(startDate);
                date.setDate(startDate.getDate() + i);
                const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
                const dayNumber = date.getDate(); 
                labels.push(`${dayName} ${dayNumber}`);
                presentData.push(0);
                absentData.push(0);
            }
        } else if (period === 'month') {
            labels = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
            presentData = [0, 0, 0, 0];
            absentData = [0, 0, 0, 0];
        } else if (period === 'semester') {
            const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const now = new Date();
            const currentMonth = now.getMonth();
            for (let i = 5; i >= 0; i--) {
                const monthIndex = (currentMonth - i + 12) % 12;
                labels.unshift(monthNames[monthIndex]);
                presentData.unshift(0);
                absentData.unshift(0);
            }
        }
        return { labels, presentData, absentData };
    }
    
    if (hasAttendanceData) {
        const normalizeDate = (dateString) => {
            try {
                return new Date(dateString).toISOString().split('T')[0];
            } catch (e) {
                return dateString;
            }
        };
        
        if (period === 'week') {
            const today = new Date();
            const currentDay = today.getDay();
            const startDate = new Date(today);
            startDate.setDate(today.getDate() - (currentDay === 0 ? 6 : currentDay - 1));
            
            for (let i = 0; i < 7; i++) {
                const date = new Date(startDate);
                date.setDate(startDate.getDate() + i);
                const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
                const dayNumber = date.getDate();
                labels.push(`${dayName} ${dayNumber}`);
                
                const dateStr = normalizeDate(date);
                const isToday = dateStr === normalizeDate(new Date());
                
                if (attendanceRecords.length > 0) {
                    const record = attendanceRecords.find(r => normalizeDate(r.date) === dateStr);
                    if (record) {
                        if (record.status === 'present') {
                            presentData.push(1);
                            absentData.push(0);
                        } else if (record.status === 'absent') {
                            presentData.push(0);
                            absentData.push(1);
                        } else {
                            presentData.push(0);
                            absentData.push(0);
                        }
                    } else if (isToday && presentCount > 0 && absentCount === 0) {
                        presentData.push(1);
                        absentData.push(0);
                    } else {
                        presentData.push(0);
                        absentData.push(0);
                    }
                } else if (totalClasses > 0) {
                    const isToday = dateStr === normalizeDate(new Date());
                    if (isToday) {
                        if (presentCount > 0 && absentCount === 0) {
                            presentData.push(1);
                            absentData.push(0);
                        } else if (absentCount > 0 && presentCount === 0) {
                            presentData.push(0);
                            absentData.push(1);
                        } else if (presentCount > 0) {
                            presentData.push(1);
                            absentData.push(0);
                        } else {
                            presentData.push(0);
                            absentData.push(0);
                        }
                    } else {
                        presentData.push(0);
                        absentData.push(0);
                    }
                } else {
                    presentData.push(0);
                    absentData.push(0);
                }
            }
        } else if (period === 'month') {
            labels = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
            const now = new Date();
            const fourWeeksAgo = new Date(now);
            fourWeeksAgo.setDate(now.getDate() - 28);
            
            const weeklyData = [
                { present: 0, absent: 0 },
                { present: 0, absent: 0 },
                { present: 0, absent: 0 },
                { present: 0, absent: 0 }
            ];
            
            if (attendanceRecords.length > 0) {
                attendanceRecords.forEach(record => {
                    try {
                        const recordDate = new Date(record.date);
                        if (recordDate >= fourWeeksAgo && recordDate <= now) {
                            const daysAgo = Math.floor((now - recordDate) / (24 * 60 * 60 * 1000));
                            const weekIndex = Math.min(3, Math.floor(daysAgo / 7));
                            if (weekIndex >= 0 && weekIndex < 4) {
                                if (record.status === 'present') weeklyData[weekIndex].present++;
                                else if (record.status === 'absent') weeklyData[weekIndex].absent++;
                            }
                        }
                    } catch (e) {
                        console.error('Error processing record for month view:', e);
                    }
                });
            } else if (totalClasses > 0) {
                if (presentCount > 0) weeklyData[0].present = presentCount;
                if (absentCount > 0) weeklyData[0].absent = absentCount;
            }
            
            weeklyData.forEach(week => {
                presentData.push(week.present);
                absentData.push(week.absent);
            });
        } else if (period === 'semester') {
            const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const now = new Date();
            const currentMonth = now.getMonth();
            const currentYear = now.getFullYear();
            
            labels = [];
            const monthData = [];
            for (let i = 5; i >= 0; i--) {
                const monthIndex = (currentMonth - i + 12) % 12;
                const yearOffset = (currentMonth - i < 0) ? 1 : 0;
                const year = currentYear - yearOffset;
                labels.push(`${monthNames[monthIndex]} ${year}`);
                monthData.push({ monthIndex, year, present: 0, absent: 0 });
            }
            
            if (attendanceRecords.length > 0) {
                attendanceRecords.forEach(record => {
                    try {
                        const recordDate = new Date(record.date);
                        const recordMonth = recordDate.getMonth();
                        const recordYear = recordDate.getFullYear();
                        
                        const matchingMonthIndex = monthData.findIndex(
                            m => m.monthIndex === recordMonth && m.year === recordYear
                        );
                        
                        if (matchingMonthIndex !== -1) {
                            if (record.status === 'present') monthData[matchingMonthIndex].present++;
                            else if (record.status === 'absent') monthData[matchingMonthIndex].absent++;
                        }
                    } catch (e) {
                        console.error('Error processing record for semester view:', e);
                    }
                });
            } else if (totalClasses > 0) {
                if (presentCount > 0) monthData[monthData.length - 1].present = presentCount;
                if (absentCount > 0) monthData[monthData.length - 1].absent = absentCount;
            }
            
            monthData.forEach(month => {
                presentData.push(month.present);
                absentData.push(month.absent);
            });
        }
    }
    
    return { labels, presentData, absentData };
}

function formatDate(dateString) {
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(dateString).toLocaleDateString(undefined, options);
}

function showAlert(message, type = 'info') {
    let alertContainer = document.getElementById('alertContainer');
    if (!alertContainer) {
        alertContainer = document.createElement('div');
        alertContainer.id = 'alertContainer';
        alertContainer.style.position = 'fixed';
        alertContainer.style.top = '20px';
        alertContainer.style.right = '20px';
        alertContainer.style.zIndex = '1050';
        alertContainer.style.maxWidth = '350px';
        document.body.appendChild(alertContainer);
    }
    const alert = document.createElement('div');
    alert.className = `alert alert-${type} alert-dismissible fade show`;
    alert.innerHTML = `
        ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    `;
    alertContainer.appendChild(alert);
    setTimeout(() => {
        alert.classList.remove('show');
        setTimeout(() => alert.remove(), 150);
    }, 5000);
}

function updateAttendanceCircle(percentage) {
    const circle = document.querySelector('.percentage-circle circle:nth-child(2)');
    const percentageValue = document.querySelector('.percentage-value');
    const circleContainer = document.querySelector('.percentage-circle-container');
    if (!circle || !percentageValue || !circleContainer) return;
    
    const radius = circle.getAttribute('r');
    const circumference = 2 * Math.PI * radius;
    circle.style.strokeDasharray = circumference;
    const offset = circumference - (percentage / 100) * circumference;
    circle.style.strokeDashoffset = offset;
    
    percentageValue.textContent = `${percentage}%`;
    circleContainer.classList.remove('attendance-high', 'attendance-medium', 'attendance-low');
    
    if (percentage >= 75) {
        circleContainer.classList.add('attendance-high');
    } else if (percentage >= 50) {
        circleContainer.classList.add('attendance-medium');
    } else {
        circleContainer.classList.add('attendance-low');
    }
}

async function syncAttendanceWithDatabase() {
    try {
        const token = localStorage.getItem('token');
        if (!token || !subjectData || !subjectData._id) {
            return false;
        }
        
        try {
            const attendanceResponse = await fetch(`http://localhost:3000/api/attendance/${subjectData._id}`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (attendanceResponse.ok) {
                const attendanceData = await attendanceResponse.json();
                if (attendanceData && attendanceData.attendance && Array.isArray(attendanceData.attendance)) {
                    subjectData.attendance = attendanceData.attendance.map(record => {
                        if (record.date) {
                            return {
                                ...record,
                                date: new Date(record.date).toISOString().split('T')[0]
                            };
                        }
                        return record;
                    });
                }
            }
        } catch (attendanceError) {
            console.error('Error fetching attendance data:', attendanceError);
        }
        
        try {
            const response = await fetch(`http://localhost:3000/api/subjects/${subjectData._id}/complete`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (response.ok) {
                const data = await response.json();
                if (data.subject) {
                    if (data.subject.attendance && Array.isArray(data.subject.attendance)) {
                        data.subject.attendance = data.subject.attendance.map(record => {
                            if (record.date) {
                                return {
                                    ...record,
                                    date: new Date(record.date).toISOString().split('T')[0]
                                };
                            }
                            return record;
                        });
                    }
                    subjectData = data.subject;
                    updateUIFromDatabaseData();
                    return true;
                }
            }
        } catch (error) {
            console.error('Error syncing complete data:', error);
        }
        return false;
    } catch (error) {
        console.error('Error syncing attendance:', error);
        return false;
    }
}

function updateUIFromDatabaseData() {
    if (!subjectData) return;
    
    let totalClasses = 0;
    let presentCount = 0;
    let absentCount = 0;
    
    if (subjectData.stats) {
        totalClasses = subjectData.stats.totalClasses || 0;
        presentCount = subjectData.stats.presentCount || 0;
        absentCount = subjectData.stats.absentCount || 0;
    } else if (subjectData.attendance && Array.isArray(subjectData.attendance)) {
        totalClasses = subjectData.attendance.length;
        presentCount = subjectData.attendance.filter(record => record.status === 'present').length;
        absentCount = subjectData.attendance.filter(record => record.status === 'absent').length;
    } else {
        totalClasses = subjectData.totalClass || 0;
        presentCount = subjectData.totalPresent || 0;
        absentCount = totalClasses - presentCount;
    }
    
    if (totalClasses === 0 && presentCount === 0 && absentCount === 0) {
        const uiTotalClasses = parseInt(document.getElementById('totalClasses').textContent) || 0;
        const uiPresentCount = parseInt(document.getElementById('presentCount').textContent) || 0;
        const uiAbsentCount = parseInt(document.getElementById('absentCount').textContent) || 0;
        
        if (uiTotalClasses > 0 || uiPresentCount > 0 || uiAbsentCount > 0) {
            totalClasses = uiTotalClasses;
            presentCount = uiPresentCount;
            absentCount = uiAbsentCount;
        }
    }
    
    document.getElementById('totalClasses').textContent = totalClasses;
    document.getElementById('presentCount').textContent = presentCount;
    document.getElementById('absentCount').textContent = absentCount;
    
    const percentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : 0;
    updateAttendanceCircle(percentage);
    
    const activeButton = document.querySelector('.period-selector .btn.active');
    if (activeButton) {
        initializeAttendanceChart(activeButton.dataset.period);
    } else {
        initializeAttendanceChart('week');
    }
}