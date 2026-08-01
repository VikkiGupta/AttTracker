// Fetch all subjects directly from MongoDB via API (NO LOCAL STORAGE)
async function fetchSubjectsFromAPI() {
  try {
    const token = localStorage.getItem('token');
    if (!token) return [];
    
    console.log("Fetching subjects from API...");
    const response = await fetch('http://localhost:3000/api/subjects', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (response.ok) {
      const data = await response.json();
      if (data && data.subjects && Array.isArray(data.subjects)) {
        console.log(`Successfully fetched ${data.subjects.length} subjects from API`);
        return data.subjects;
      }
    }
    return [];
  } catch (error) {
    console.error("Error fetching subjects from API:", error);
    return [];
  }
}

async function generateSubjectInputs() {
  // Get previously saved subjects directly from MongoDB
  const savedSubjects = await fetchSubjectsFromAPI();
  const container = document.getElementById('subjectsContainer');
  container.innerHTML = '';
  
  // Get count from dropdown
  const numSubjectsSelect = document.getElementById('numSubjects');
  
  // If we have saved subjects, set the dropdown value to match it
  if (savedSubjects && savedSubjects.length > 0) {
    numSubjectsSelect.value = Math.min(savedSubjects.length, 10).toString();
    const count = savedSubjects.length;
    
    for (let i = 0; i < count; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'form-floating mb-3 fade-in';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'form-control';
      input.id = `subject${i+1}`;
      input.name = `subject${i+1}`;
      input.placeholder = `Subject ${i+1}`;
      input.required = true;
      input.setAttribute("autocomplete", "off");
      
      // Store the subject ID and original name for tracking changes
      if (savedSubjects[i]._id) {
        input.dataset.subjectId = savedSubjects[i]._id;
        input.dataset.originalName = savedSubjects[i].name;
      }
      
      // Pre-fill with saved value
      input.value = savedSubjects[i].name;
      
      // Add visual feedback when subject name is changed
      input.addEventListener('input', function() {
        if (this.dataset.originalName && this.value !== this.dataset.originalName) {
          this.classList.add('border-warning');
        } else {
          this.classList.remove('border-warning');
        }
      });

      const label = document.createElement('label');
      label.setAttribute('for', `subject${i+1}`);
      label.textContent = `Subject ${i+1}`;

      wrapper.appendChild(input);
      wrapper.appendChild(label);
      container.appendChild(wrapper);
    }
  } else {
    // No saved subjects, use the dropdown value
    const count = parseInt(numSubjectsSelect.value);
    
    for (let i = 1; i <= count; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'form-floating mb-3 fade-in';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'form-control';
      input.id = `subject${i}`;
      input.name = `subject${i}`;
      input.placeholder = `Subject ${i}`;
      input.required = true;
      input.setAttribute("autocomplete", "off");

      const label = document.createElement('label');
      label.setAttribute('for', `subject${i}`);
      label.textContent = `Subject ${i}`;

      wrapper.appendChild(input);
      wrapper.appendChild(label);
      container.appendChild(wrapper);
    }
  }
}

// Create each subject via API with retry logic
async function createSubjectWithRetry(token, subjectName, maxRetries = 2) {
  let retries = 0;
  
  while (retries <= maxRetries) {
    try {
      console.log(`Attempting to create subject: ${subjectName} (attempt ${retries + 1})`);
      
      const response = await fetch('http://localhost:3000/api/subjects', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ name: subjectName })
      });
      
      if (response.ok) {
        const data = await response.json();
        return data;
      }
      
      if (response.status === 400) {
        throw new Error(`Failed to create subject: ${subjectName} (Status: ${response.status})`);
      }
      
      await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, retries)));
      retries++;
      
    } catch (error) {
      if (retries >= maxRetries) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, retries)));
      retries++;
    }
  }
  
  throw new Error(`Failed to create subject after ${maxRetries} retries: ${subjectName}`);
}

// Handle form submission with better rename handling
document.addEventListener('DOMContentLoaded', async function() {
  const form = document.getElementById('scheduleForm');
  const numSubjectsSelect = document.getElementById('numSubjects');
  
  try {
    const container = document.getElementById('subjectsContainer');
    container.innerHTML = '<div class="text-center my-4"><div class="spinner-border text-primary" role="status"><span class="visually-hidden">Loading...</span></div><p class="mt-2">Loading your subjects...</p></div>';
    
    numSubjectsSelect.addEventListener('change', async function() {
      await generateSubjectInputs();
    });
    
    await generateSubjectInputs();
  } catch (error) {
    console.error('Error initializing form:', error);
    alert('There was an error loading your subjects. Please try again later.');
  }
  
  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const submitBtn = form.querySelector('button[type="submit"]');
    const originalText = submitBtn.textContent;
    
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Submitting...';
    
    try {
      const token = localStorage.getItem('token');
      
      if (!token) {
        window.location.href = '../new_signin_signup/index.html';
        return;
      }
      
      const subjectInputs = document.querySelectorAll('input[id^="subject"]');
      const newSubjects = [];
      const renamedSubjects = [];
      
      for (const input of subjectInputs) {
        if (input.value.trim()) {
          const subjectValue = input.value.trim();
          
          if (input.dataset.subjectId && input.dataset.originalName && subjectValue !== input.dataset.originalName) {
            renamedSubjects.push({
              id: input.dataset.subjectId,
              oldName: input.dataset.originalName,
              newName: subjectValue
            });
          } else if (!input.dataset.subjectId) {
            newSubjects.push(subjectValue);
          }
        }
      }
      
      // Process renamed subjects first - delete from MongoDB and recreate
      if (renamedSubjects.length > 0) {
        for (const rename of renamedSubjects) {
          const deleteResponse = await fetch(`http://localhost:3000/api/subjects/${rename.id}`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          });
          
          if (!deleteResponse.ok) {
            console.error(`Failed to delete subject ${rename.oldName} for rename`);
          }
          
          await createSubjectWithRetry(token, rename.newName);
        }
      }
      
      // Process new subjects
      if (newSubjects.length > 0) {
        const creationPromises = newSubjects.map(name => createSubjectWithRetry(token, name));
        await Promise.all(creationPromises);
      }
      
      // Redirect to schedule entry page
      window.location.href = 'subwise_time_table_entry/index.html';
      
    } catch (error) {
      console.error('Error creating/updating subjects:', error);
      
      let errorMessage = 'Failed to update subjects. ';
      if (error.message && error.message.includes('Status: 401')) {
        errorMessage += 'Your session has expired. Please sign in again.';
        setTimeout(() => {
          localStorage.removeItem('token');
          window.location.href = '../new_signin_signup/index.html';
        }, 3000);
      } else if (error.message && error.message.includes('Status: 400')) {
        errorMessage += 'Invalid subject data. Please check your inputs.';
      } else if (error.name === 'TypeError' && error.message.includes('Failed to fetch')) {
        errorMessage += 'Could not connect to the server. Please check your internet connection.';
      } else {
        errorMessage += 'Please try again.';
      }
      
      alert(errorMessage);
      submitBtn.disabled = false;
      submitBtn.textContent = originalText;
    }
  });
});