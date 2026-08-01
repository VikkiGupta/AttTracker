document.addEventListener('DOMContentLoaded', async function() {
    // Get elements safely
    const subjectGrid = document.getElementById('subjectGrid');
    const emptyState = document.getElementById('emptyState');
    const loadingIndicator = document.getElementById('loadingIndicator');
    const scheduleLink = document.getElementById('scheduleLink');
    const scheduleModalElement = document.getElementById('scheduleModal');
    const scheduleContent = document.getElementById('scheduleContent');
    const scheduleLoading = document.getElementById('scheduleLoading');
    const username = document.getElementById('username');
    const signOutBtn = document.getElementById('signOutBtn');
    
    // Safely initialize Bootstrap modal only if it exists in the HTML
    const scheduleModal = scheduleModalElement ? new bootstrap.Modal(scheduleModalElement) : null;
    
    // GET TOKEN: Sirf token ke liye local storage use karenge
    const token = localStorage.getItem('token');
    
    // If no token, redirect to login
    if (!token) {
        window.location.href = '../new_signin_signup/index.html';
        return;
    }
    
    // Handle sign out
    if (signOutBtn) {
        signOutBtn.addEventListener('click', function() {
            localStorage.removeItem('token'); // Bas token remove karo
            window.location.href = '../landing_page/index.html';
        });
    }
    
    // Show loading indicator initially
    if (loadingIndicator) loadingIndicator.classList.remove('d-none');
    if (emptyState) emptyState.classList.add('d-none');
    
    // Setups
    setupSubjectModal();
    setupNotifications();
    
    // DIRECT API CALL: Dashboard data mongodb se fetch hoga
    await fetchDashboardData();
    
    // Handle schedule link click
    if (scheduleLink) {
        scheduleLink.addEventListener('click', function(e) {
            e.preventDefault();
            fetchSchedule();
            if (scheduleModal) scheduleModal.show();
        });
    }
    
    // ---------------------------------------------------------
    // API FUNCTIONS (Sirf Backend se communication)
    // ---------------------------------------------------------

    async function fetchDashboardData() {
        if (loadingIndicator) loadingIndicator.classList.remove('d-none');
        if (emptyState) emptyState.classList.add('d-none');
        if (subjectGrid) subjectGrid.classList.add('d-none');
        
        try {
            const response = await fetch('http://localhost:3000/api/dashboard', {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (!response.ok) throw new Error('Failed to fetch dashboard data');
            
            const data = await response.json();
            if (loadingIndicator) loadingIndicator.classList.add('d-none');
            
            // Set Username directly from DB response
            if (data.user && data.user.username && username) {
                username.textContent = data.user.username;
            }
            
            // Display subjects from DB
            if (data.subjects && data.subjects.length > 0) {
                displaySubjects(data.subjects);
            } else {
                showEmptyState();
            }
            
        } catch (error) {
            console.error('Error fetching dashboard:', error);
            if (loadingIndicator) loadingIndicator.classList.add('d-none');
            showEmptyState();
            showAlert('danger', 'Failed to load data. Make sure backend server is running.');
        }
    }
    
    // Display Subjects (Render to DOM)
    function displaySubjects(subjects) {
        if (!subjects || subjects.length === 0) {
            showEmptyState();
            return;
        }
        
        if (emptyState) emptyState.classList.add('d-none');
        if (subjectGrid) {
            subjectGrid.classList.remove('d-none');
            subjectGrid.innerHTML = '';
            
            const subjectIcons = [
                'bi-book', 'bi-calculator', 'bi-globe', 'bi-palette', 
                'bi-laptop', 'bi-graph-up', 'bi-briefcase', 'bi-lightbulb',
                'bi-gear', 'bi-box'
            ];
            
            subjects.forEach((subject, index) => {
                if (!subject || !subject._id) return; // ID zaroori hai mongodb navigation ke liye
                
                const totalClass = subject.totalClass || 0;
                const totalPresent = subject.totalPresent || 0;
                const attendancePercentage = totalClass > 0 ? Math.round((totalPresent / totalClass) * 100) : 0;
                const iconClass = subjectIcons[index % subjectIcons.length];
                
                const cardContainer = document.createElement('div');
                cardContainer.className = 'subject-card-container';
                
                const subjectCard = document.createElement('a');
                // Redirect via MongoDB _id
                subjectCard.href = `../sub1_page/index.html?id=${encodeURIComponent(subject._id)}`;
                
                subjectCard.className = `subject-card card p-4 text-center`;
                subjectCard.style.backgroundColor = getSubjectBackgroundColor(index);
                subjectCard.style.borderLeft = `4px solid ${getSubjectBorderColor(index)}`;
                
                subjectCard.innerHTML = `
                    <div class="subject-icon">
                        <i class="bi ${iconClass}" style="color: ${getSubjectBorderColor(index)};"></i>
                    </div>
                    <h5 class="card-title fw-semibold">${subject.name}</h5>
                    <div class="attendance-indicator">
                        <div class="attendance-percentage" style="color: ${getAttendanceColor(attendancePercentage)}">
                            ${attendancePercentage}%
                        </div>
                        <div class="attendance-details">
                            <span>${totalPresent}/${totalClass}</span> classes attended
                        </div>
                    </div>
                `;
                
                cardContainer.appendChild(subjectCard);
                
                // Delete Button
                const removeButton = document.createElement('button');
                removeButton.className = 'btn btn-danger btn-sm remove-subject-btn';
                removeButton.innerHTML = '<i class="bi bi-trash"></i> Remove';
                
                removeButton.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (confirm(`Are you sure you want to remove ${subject.name}?`)) {
                        removeSubject(subject._id, subject.name);
                    }
                });
                
                cardContainer.appendChild(removeButton);
                subjectGrid.appendChild(cardContainer);
            });
            
            if (subjectGrid.children.length === 0) showEmptyState();
        }
    }
    
    // Delete Subject directly from Database
    async function removeSubject(subjectId, subjectName) {
        try {
            const response = await fetch(`http://localhost:3000/api/subjects/${subjectId}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (!response.ok) throw new Error(`Failed to delete subject.`);
            
            // Re-fetch data from DB after successful deletion
            await fetchDashboardData();
            showAlert('success', `Subject "${subjectName}" has been removed.`);
            
        } catch (error) {
            console.error('Error removing subject:', error);
            showAlert('danger', `Failed to remove subject: ${error.message}`);
        }
    }

    // Create Subject in Database
    async function createSubjectWithRetry(token, subjectName, maxRetries = 2) {
        let retries = 0;
        while (retries <= maxRetries) {
            try {
                const response = await fetch('http://localhost:3000/api/subjects', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ name: subjectName })
                });
                
                if (response.ok) return await response.json();
                if (response.status === 400) throw new Error(`Bad Request`);
                
                await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, retries)));
                retries++;
            } catch (error) {
                if (retries >= maxRetries) throw error;
                await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, retries)));
                retries++;
            }
        }
        throw new Error(`Failed to create subject: ${subjectName}`);
    }

    // ---------------------------------------------------------
    // SCHEDULE API & UI FUNCTIONS
    // ---------------------------------------------------------
    
    function fetchSchedule() {
        if (scheduleLoading) scheduleLoading.classList.remove('d-none');
        if (scheduleContent) scheduleContent.classList.add('d-none');
        
        fetch('http://localhost:3000/api/schedule', {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        })
        .then(res => {
            if (!res.ok) throw new Error('Failed to fetch schedule');
            return res.json();
        })
        .then(data => {
            if (scheduleLoading) scheduleLoading.classList.add('d-none');
            if (scheduleContent) scheduleContent.classList.remove('d-none');
            
            if (data.hasSchedule && data.schedule) {
                displaySchedule(data.schedule);
            } else if (scheduleContent) {
                scheduleContent.innerHTML = `
                    <div class="text-center py-4">
                        <i class="bi bi-calendar-x fs-1 text-muted mb-3"></i>
                        <h4>No Schedule Set Up</h4>
                        <p class="text-muted">You haven't created a schedule yet.</p>
                    </div>
                `;
                const manageBtn = document.getElementById('manageScheduleBtn');
                if (manageBtn) manageBtn.textContent = 'Create Schedule';
            }
        })
        .catch(error => {
            if (scheduleLoading) scheduleLoading.classList.add('d-none');
            if (scheduleContent) {
                scheduleContent.classList.remove('d-none');
                scheduleContent.innerHTML = `<div class="alert alert-danger">Failed to load schedule.</div>`;
            }
        });
    }
    
    function displaySchedule(schedule) {
        if (!scheduleContent) return;
        if (!schedule.subjects || schedule.subjects.length === 0) {
            scheduleContent.innerHTML = `<div class="text-center py-4"><h4>No Classes Scheduled</h4></div>`;
            return;
        }
        
        let html = `<div class="table-responsive"><table class="table table-bordered"><thead><tr><th>Subject</th><th>Days</th></tr></thead><tbody>`;
        schedule.subjects.forEach(item => {
            const subjectName = item.subjectId ? item.subjectId.name : 'Unknown Subject';
            html += `<tr><td>${subjectName}</td><td>${item.days.join(', ')}</td></tr>`;
        });
        html += `</tbody></table></div>`;
        
        scheduleContent.innerHTML = html;
        const manageBtn = document.getElementById('manageScheduleBtn');
        if (manageBtn) manageBtn.textContent = 'Edit Schedule';
    }

    // ---------------------------------------------------------
    // UI HELPER FUNCTIONS
    // ---------------------------------------------------------

    function showEmptyState() {
        if (emptyState) emptyState.classList.remove('d-none');
        if (subjectGrid) subjectGrid.classList.add('d-none');
    }
    
    function getAttendanceColor(percentage) {
        if (percentage >= 75) return '#4caf50';
        if (percentage >= 50) return '#ff9800';
        return '#f44336';
    }
    
    function getSubjectBackgroundColor(index) {
        const colors = ['#e6f3ff', '#eefae6', '#fff8dc', '#fce4ec', '#f2f0fc', '#e8f5e9', '#fff3e0'];
        return colors[index % colors.length];
    }
    
    function getSubjectBorderColor(index) {
        const colors = ['#1976d2', '#388e3c', '#f57c00', '#d32f2f', '#512da8', '#0097a7', '#7b1fa2'];
        return colors[index % colors.length];
    }

    function setupNotifications() { /* Notifications logic here */ }

    function showAlert(type, message) {
        const alertDiv = document.createElement('div');
        alertDiv.className = `alert alert-${type} alert-dismissible fade show position-fixed top-0 end-0 m-3`;
        alertDiv.style.zIndex = '9999';
        alertDiv.innerHTML = `${message}<button type="button" class="btn-close" data-bs-dismiss="alert"></button>`;
        document.body.appendChild(alertDiv);
        setTimeout(() => {
            alertDiv.classList.remove('show');
            setTimeout(() => alertDiv.remove(), 150);
        }, 3500);
    }

    // ---------------------------------------------------------
    // MODAL SUBJECT CREATION
    // ---------------------------------------------------------

    function generateSubjectInputs() {
        const container = document.getElementById('subjectsContainer');
        const numSelect = document.getElementById('numSubjects');
        if (!container || !numSelect) return;
        
        container.innerHTML = '';
        for (let i = 1; i <= parseInt(numSelect.value); i++) {
            container.innerHTML += `
                <div class="form-floating mb-3">
                    <input type="text" class="form-control" id="subject${i}" placeholder="Subject ${i}" required autocomplete="off">
                    <label for="subject${i}">Subject ${i}</label>
                </div>
            `;
        }
    }

    function setupSubjectModal() {
        const numSelect = document.getElementById('numSubjects');
        const saveBtn = document.getElementById('saveSubjectsBtn');
        
        if (numSelect) {
            numSelect.addEventListener('change', generateSubjectInputs);
            numSelect.value = "1";
            generateSubjectInputs();
        }
        
        if (saveBtn) {
            saveBtn.addEventListener('click', async function() {
                saveBtn.disabled = true;
                saveBtn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Saving...';
                
                try {
                    const inputs = document.querySelectorAll('#subjectsContainer input');
                    const newSubjects = Array.from(inputs).map(inp => inp.value.trim()).filter(val => val);
                    
                    if (newSubjects.length === 0) {
                        showAlert('warning', 'Please enter at least one subject name.');
                        return;
                    }
                    
                    for (const name of newSubjects) {
                        await createSubjectWithRetry(token, name);
                    }
                    
                    await fetchDashboardData();
                    if (scheduleModal) scheduleModal.hide();
                    showAlert('success', 'Subjects added successfully!');
                    
                } catch (error) {
                    console.error('Error:', error);
                    showAlert('danger', 'Failed to add subjects. Ensure backend is running.');
                } finally {
                    saveBtn.disabled = false;
                    saveBtn.textContent = 'Save Subjects';
                }
            });
        }
    }
});