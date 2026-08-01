const token = localStorage.getItem('token');
const subjectBlocksContainer = document.getElementById('subjectBlocksContainer');
const submitButton = document.getElementById('submitBtn');
const settingBtn = document.getElementById('settingBtn');
const loadingSpinner = document.getElementById('loadingSpinner');
const resultContainer = document.getElementById('resultContainer');
const resultMessage = document.getElementById('resultMessage');

// State tracking variables
let hasExistingAttendance = false;
let originalStatuses = {};
let hasChanges = false;

// Initialize Date object for UI
const today = new Date();
const dateFormatOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
document.getElementById('currentDate').textContent = today.toLocaleDateString('en-US', dateFormatOptions);

// If no token, redirect to login
if (!token) {
  window.location.href = '../new_signin_signup/index.html';
}

// ---------------------------------------------------------
// FETCH DATA DIRECTLY FROM MONGODB (VIA API)
// ---------------------------------------------------------
async function fetchTodayData() {
  if (loadingSpinner) loadingSpinner.classList.remove('d-none');
  if (submitButton) submitButton.disabled = true;
  if (subjectBlocksContainer) subjectBlocksContainer.innerHTML = '';

  try {
    const response = await fetch('http://localhost:3000/api/attendance/today', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) throw new Error('Failed to fetch data');

    const data = await response.json();
    
    let records = [];
    
    // Case 1: Attendance already marked for today
    if (data.hasAttendance && data.attendance && data.attendance.records) {
      hasExistingAttendance = true;
      records = data.attendance.records; // From MongoDB Attendance Collection
      
      // Show info message
      const notificationEl = document.createElement('div');
      notificationEl.className = 'alert alert-info mb-3';
      notificationEl.innerHTML = `<i class="bi bi-info-circle me-2"></i> You have already marked your attendance for today. Changes will update your previous selections.`;
      subjectBlocksContainer.appendChild(notificationEl);
    } 
    // Case 2: No attendance yet, but schedule exists for today
    else if (data.records) {
      hasExistingAttendance = false;
      records = data.records; // From MongoDB Schedule Collection
    }
    
    // Store original statuses for comparison
    originalStatuses = {};
    records.forEach(record => {
      originalStatuses[record.subject] = record.status;
    });

    // Create UI based on records
    createSubjectBlocks(records);
    
    if (submitButton) submitButton.disabled = true; // Disabled until user makes a change
    
  } catch (error) {
    console.error('Error fetching data:', error);
    const errorEl = document.createElement('div');
    errorEl.className = 'alert alert-danger';
    errorEl.textContent = 'Failed to load today\'s subjects. Please make sure backend is running.';
    subjectBlocksContainer.appendChild(errorEl);
  } finally {
    if (loadingSpinner) loadingSpinner.classList.add('d-none');
  }
}

// ---------------------------------------------------------
// RENDER SUBJECT BLOCKS
// ---------------------------------------------------------
function createSubjectBlocks(records) {
  if (!records || records.length === 0) {
    const noSubjectsEl = document.createElement('div');
    noSubjectsEl.className = 'alert alert-warning text-center p-4';
    noSubjectsEl.innerHTML = `
      <i class="bi bi-calendar-x fs-1 d-block mb-2"></i>
      <h5>No Classes Scheduled</h5>
      <p class="mb-0">You don't have any classes scheduled for today.</p>
    `;
    subjectBlocksContainer.appendChild(noSubjectsEl);
    if (submitButton) submitButton.style.display = 'none'; // Hide submit button
    return;
  }

  // Ensure button is visible
  if (submitButton) submitButton.style.display = 'block';

  records.forEach(record => {
    const subjectName = record.subject;
    const status = record.status; // 'Present', 'Absent', 'No Class Today', 'Not Selected'
    
    const subjectBlock = document.createElement('div');
    subjectBlock.className = 'subject-block mb-3 p-3 border rounded bg-white shadow-sm position-relative';
    subjectBlock.dataset.subjectName = subjectName;

    // Badges based on existing status
    let statusBadge = '';
    if (status && status !== 'Not Selected') {
      const badgeClass = status === 'Present' ? 'bg-success' : status === 'Absent' ? 'bg-danger' : 'bg-warning';
      const badgeIcon = status === 'Present' ? 'bi-check-circle' : status === 'Absent' ? 'bi-x-circle' : 'bi-dash-circle';
      
      statusBadge = `
        <span class="status-badge badge ${badgeClass} position-absolute top-0 end-0 m-2">
          <i class="bi ${badgeIcon}"></i> ${status}
        </span>
      `;
    }

    // Convert spaces in name to avoid HTML ID issues
    const safeId = subjectName.replace(/\s+/g, '-');

    subjectBlock.innerHTML = `
      <div class="subject-title fw-bold fs-5 mb-3">${subjectName}</div>
      ${statusBadge}
      
      <div class="form-check form-check-inline">
        <input class="form-check-input status-radio" type="radio" name="status-${safeId}" id="present-${safeId}" value="Present" ${status === 'Present' ? 'checked' : ''}>
        <label class="form-check-label text-success fw-semibold" for="present-${safeId}">Present</label>
      </div>
      
      <div class="form-check form-check-inline">
        <input class="form-check-input status-radio" type="radio" name="status-${safeId}" id="absent-${safeId}" value="Absent" ${status === 'Absent' ? 'checked' : ''}>
        <label class="form-check-label text-danger fw-semibold" for="absent-${safeId}">Absent</label>
      </div>
      
      <div class="form-check form-check-inline">
        <input class="form-check-input status-radio" type="radio" name="status-${safeId}" id="noclass-${safeId}" value="No Class Today" ${status === 'No Class Today' ? 'checked' : ''}>
        <label class="form-check-label text-warning fw-semibold" for="noclass-${safeId}">No Class</label>
      </div>
      
      <div class="status-change-alert mt-2 text-danger small d-none">
        <i class="bi bi-exclamation-triangle"></i> You are modifying your previous status.
      </div>
    `;

    subjectBlocksContainer.appendChild(subjectBlock);
    
    // Add event listeners to check for changes
    const radios = subjectBlock.querySelectorAll('.status-radio');
    radios.forEach(radio => {
      radio.addEventListener('change', (e) => {
        const newStatus = e.target.value;
        const originalStatus = originalStatuses[subjectName];
        const changeAlert = subjectBlock.querySelector('.status-change-alert');
        
        // Show alert if modifying existing DB value
        if (originalStatus && originalStatus !== 'Not Selected' && newStatus !== originalStatus) {
          changeAlert.classList.remove('d-none');
        } else {
          changeAlert.classList.add('d-none');
        }
        
        checkForChanges();
      });
    });
  });
}

// ---------------------------------------------------------
// CHECK IF ANYTHING WAS MODIFIED
// ---------------------------------------------------------
function checkForChanges() {
  const subjectBlocks = document.querySelectorAll('.subject-block');
  hasChanges = false;
  
  subjectBlocks.forEach(block => {
    const subjectName = block.dataset.subjectName;
    const checkedRadio = block.querySelector('.status-radio:checked');
    
    if (checkedRadio) {
      const currentStatus = checkedRadio.value;
      const originalStatus = originalStatuses[subjectName];
      
      if (!originalStatus || currentStatus !== originalStatus) {
        hasChanges = true;
      }
    }
  });
  
  submitButton.disabled = !hasChanges;
  
  if (hasExistingAttendance) {
    submitButton.textContent = 'Update Attendance';
    submitButton.className = 'btn btn-warning w-100 py-2 fw-bold';
  } else {
    submitButton.textContent = 'Submit Attendance';
    submitButton.className = 'btn btn-primary w-100 py-2 fw-bold';
  }
}

// ---------------------------------------------------------
// POST DATA DIRECTLY TO MONGODB (VIA API)
// ---------------------------------------------------------
async function submitAttendance(event) {
  event.preventDefault();
  
  if (loadingSpinner) loadingSpinner.classList.remove('d-none');
  if (submitButton) submitButton.disabled = true;
  if (resultContainer) resultContainer.classList.add('d-none');

  try {
    const subjectBlocks = document.querySelectorAll('.subject-block');
    const records = [];

    subjectBlocks.forEach(block => {
      const subject = block.dataset.subjectName;
      const selectedRadio = block.querySelector('.status-radio:checked');
      
      if (selectedRadio) {
        records.push({ 
          subject: subject, 
          status: selectedRadio.value // 'Present', 'Absent', or 'No Class Today'
        });
      }
    });

    if (records.length === 0) {
      throw new Error('Please select a status for at least one subject');
    }
    
    // Prepare Data
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const attendanceData = {
      date: new Date().toISOString(),
      dayOfWeek: days[new Date().getDay()],
      records: records
    };

    // API Call
    const response = await fetch('http://localhost:3000/api/attendance', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(attendanceData)
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || 'Failed to submit attendance');
    }

    // Success UI
    resultContainer.className = 'alert alert-success mt-3';
    resultMessage.innerHTML = `<i class="bi bi-check-circle-fill me-2"></i> ` + 
      (hasExistingAttendance ? 'Attendance updated successfully!' : 'Attendance submitted successfully!');
    
    hasExistingAttendance = true; // State change
    
    // Auto-refresh the page data after 2 seconds
    setTimeout(() => fetchTodayData(), 2000);
    
  } catch (error) {
    console.error('Submit Error:', error);
    resultContainer.className = 'alert alert-danger mt-3';
    resultMessage.innerHTML = `<i class="bi bi-exclamation-circle-fill me-2"></i> ${error.message}`;
  } finally {
    if (loadingSpinner) loadingSpinner.classList.add('d-none');
    resultContainer.classList.remove('d-none');
    resultContainer.scrollIntoView({ behavior: 'smooth' });
  }
}

// ---------------------------------------------------------
// EVENT LISTENERS
// ---------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  fetchTodayData();
  
  if (submitButton) submitButton.addEventListener('click', submitAttendance);
  
  if (settingBtn) {
    settingBtn.addEventListener('click', () => {
      window.location.href = '../sub_choose_page/index.html'; // Adjusted to match your schedule page
    });
  }
});