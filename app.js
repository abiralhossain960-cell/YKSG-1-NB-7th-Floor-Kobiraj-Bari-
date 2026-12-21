
import { auth, db } from "./firebase.js";

import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
    collection,
    addDoc,
    getDocs,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// =====================================
// ELEMENTS
// =====================================

const $ = id => document.getElementById(id);

const loginForm = $("loginForm");
const studentForm = $("studentForm");
const loginArea = $("loginArea");
const adminArea = $("adminArea");
const loginMessage = $("loginMessage");
const authStatus = $("authStatus");
const studentList = $("studentList");
const studentHeading = $("studentHeading");
const searchInput = $("searchInput");

const studentAuthArea = $("studentAuthArea");
const studentArea = $("studentArea");
const studentLoginForm = $("studentLoginForm");
const studentRegisterForm = $("studentRegisterForm");
const studentProfileForm = $("studentProfileForm");

let currentUser = null;
let isAdmin = false;
let isApprovedStudent = false;
let students = [];
let selectedRoom = null;

// =====================================
// SAFE HTML
// =====================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// =====================================
// CREATE ROOM CARDS
// =====================================

const roomsContainer = $("rooms");

for (let i = 1; i <= 16; i++) {
    const room = document.createElement("div");

    room.className = "room";
    room.dataset.room = i;

    room.innerHTML = `
        <div class="room-icon">
            <i class="fa-solid fa-bed"></i>
        </div>
        <div class="room-info">
            <h3>Room ${i}</h3>
            <p id="roomCount${i}">0 Students</p>
        </div>
        <div class="room-arrow">
            <i class="fa-solid fa-arrow-right"></i>
        </div>
    `;

    room.addEventListener("click", () => showRoom(i));

    roomsContainer.appendChild(room);
}

// =====================================
// DARK / LIGHT MODE
// =====================================

$("themeButton").addEventListener("click", () => {
    document.body.classList.toggle("light");

    const light = document.body.classList.contains("light");

    $("themeText").textContent =
        light ? "Dark Mode" : "Light Mode";
});

// =====================================
// AUTH SCREEN SWITCH
// =====================================

$("showStudentLogin").addEventListener("click", () => {
    studentLoginForm.classList.remove("hidden");
    studentRegisterForm.classList.add("hidden");

    $("showStudentLogin").classList.add("active");
    $("showStudentRegister").classList.remove("active");

    $("studentAuthMessage").textContent = "";
});

$("showStudentRegister").addEventListener("click", () => {
    studentRegisterForm.classList.remove("hidden");
    studentLoginForm.classList.add("hidden");

    $("showStudentRegister").classList.add("active");
    $("showStudentLogin").classList.remove("active");

    $("studentAuthMessage").textContent = "";
});

// =====================================
// ADMIN LOGIN
// =====================================

loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = $("adminEmail").value.trim();
    const password = $("adminPassword").value;

    loginMessage.textContent = "Checking admin account...";

    try {
        await signInWithEmailAndPassword(auth, email, password);
        loginMessage.textContent = "Verifying admin permission...";
    } catch (error) {
        loginMessage.textContent =
            "Login failed: " + error.message;
    }
});

// =====================================
// STUDENT REGISTRATION
// =====================================

studentRegisterForm.addEventListener("submit", async event => {
    event.preventDefault();

    const name = $("registerName").value.trim();
    const studentId = $("registerStudentId").value.trim();
    const email = $("registerEmail").value.trim();
    const password = $("registerPassword").value;

    const message = $("studentAuthMessage");

    if (!name || !studentId || !email || !password) {
        message.textContent = "Please complete all fields.";
        return;
    }

    message.textContent = "Creating your account...";

    try {
        // Create Firebase Authentication account
        const result = await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

        const uid = result.user.uid;

        // Create a pending application
        await setDoc(doc(db, "applications", uid), {
            uid: uid,
            name: name,
            studentId: studentId,
            email: email,
            status: "pending",
            createdAt: serverTimestamp()
        });

        message.textContent =
            "Registration successful! Please wait for Admin approval.";

        studentRegisterForm.reset();

        await signOut(auth);

    } catch (error) {
        message.textContent =
            "Registration failed: " + error.message;

        if (auth.currentUser) {
            await signOut(auth);
        }
    }
});

// =====================================
// STUDENT LOGIN
// =====================================

studentLoginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = $("studentLoginEmail").value.trim();
    const password = $("studentLoginPassword").value;

    $("studentAuthMessage").textContent = "Logging in...";

    try {
        await signInWithEmailAndPassword(auth, email, password);

        $("studentAuthMessage").textContent =
            "Checking student account...";

    } catch (error) {
        $("studentAuthMessage").textContent =
            "Login failed: " + error.message;
    }
});

// =====================================
// AUTHENTICATION STATE
// =====================================

onAuthStateChanged(auth, async user => {

    currentUser = user;
    isAdmin = false;
    isApprovedStudent = false;

    loginArea.classList.remove("hidden");
    adminArea.classList.add("hidden");

    studentAuthArea.classList.remove("hidden");
    studentArea.classList.add("hidden");

    if (!user) {
        authStatus.textContent = "Guest";
        await loadStudents();
        return;
    }

    authStatus.textContent = "Checking account...";

    try {

        // Check Admin permission
        const adminRef = doc(db, "admins", user.uid);
        const adminSnap = await getDoc(adminRef);

        if (
            adminSnap.exists() &&
            adminSnap.data().role === "admin"
        ) {
            isAdmin = true;

            loginArea.classList.add("hidden");
            adminArea.classList.remove("hidden");

            studentAuthArea.classList.add("hidden");

            authStatus.textContent = "Administrator";

            loginMessage.textContent =
                "Admin access verified successfully.";

            await loadStudents();
            await loadApplications();

            return;
        }

        // Check approved student profile
        const studentRef = doc(db, "students", user.uid);
        const studentSnap = await getDoc(studentRef);

        if (studentSnap.exists()) {

            const studentData = studentSnap.data();

            if (studentData.ownerUid === user.uid) {

                isApprovedStudent = true;

                studentAuthArea.classList.add("hidden");
                studentArea.classList.remove("hidden");

                authStatus.textContent = "Student";

                $("studentApprovalStatus").textContent =
                    "Your account is approved. You can update your information.";

                $("profileName").value = studentData.name || "";
                $("profileStudentId").value =
                    studentData.studentId || "";

                $("profileRoom").value =
                    studentData.room || "";

                $("profilePhone").value =
                    studentData.phone || "";

                await loadStudents();

                return;
            }
        }

        // Check pending application
        const applicationRef = doc(
            db,
            "applications",
            user.uid
        );

        const applicationSnap = await getDoc(applicationRef);

        if (applicationSnap.exists()) {

            authStatus.textContent = "Pending Student";

            $("studentAuthMessage").textContent =
                "Your registration is waiting for Admin approval.";

            studentAuthArea.classList.remove("hidden");
            studentArea.classList.add("hidden");

            await signOut(auth);

            return;
        }

        // Not an Admin or approved Student
        await signOut(auth);

        authStatus.textContent = "Guest";

        $("studentAuthMessage").textContent =
            "No approved student profile was found.";

    } catch (error) {

        console.error("Authentication error:", error);

        loginMessage.textContent =
            "Account verification error: " + error.message;
    }
});

// =====================================
// ADMIN LOGOUT
// =====================================

$("logoutButton").addEventListener("click", async () => {
    await signOut(auth);
});

// =====================================
// STUDENT LOGOUT
// =====================================

$("studentLogoutButton").addEventListener("click", async () => {
    await signOut(auth);
});

// =====================================
// ADMIN ADD STUDENT
// =====================================

studentForm.addEventListener("submit", async event => {

    event.preventDefault();

    if (!currentUser || !isAdmin) {
        alert("Only Admin can add students.");
        return;
    }

    const name = $("studentName").value.trim();
    const studentId = $("studentId").value.trim();
    const room = Number($("studentRoom").value);
    const phone = $("studentPhone").value.trim();

    if (!name || !studentId || room < 1 || room > 16) {
        alert("Please enter valid information.");
        return;
    }

    const duplicate = students.some(student =>
        String(student.studentId).toLowerCase() ===
        studentId.toLowerCase()
    );

    if (duplicate) {
        alert("This Student ID already exists.");
        return;
    }

    try {

        await addDoc(collection(db, "students"), {
            name,
            studentId,
            room,
            phone,
            ownerUid: null,
            approved: true,
            createdAt: serverTimestamp()
        });

        alert("Student added successfully!");

        studentForm.reset();

        await loadStudents();

    } catch (error) {

        alert("Could not add student: " + error.message);
    }
});

// =====================================
// ADMIN LOAD APPLICATIONS
// =====================================

async function loadApplications() {

    if (!isAdmin) return;

    try {

        const snapshot = await getDocs(
            collection(db, "applications")
        );

        const applications = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        let container = $("applicationList");

        if (!container) {
            container = document.createElement("div");
            container.id = "applicationList";

            const heading = document.createElement("h3");
            heading.textContent = "Student Registration Requests";

            heading.style.marginTop = "25px";

            adminArea.appendChild(heading);
            adminArea.appendChild(container);
        }

        const pending = applications.filter(
            item => item.status === "pending"
        );

        if (pending.length === 0) {
            container.innerHTML =
                '<p class="empty">No pending registration requests.</p>';
            return;
        }

        container.innerHTML = pending.map(item => `
            <div class="student-card" style="margin-top:12px">
                <h4>${escapeHTML(item.name)}</h4>

                <p>
                    Student ID: ${escapeHTML(item.studentId)}<br>
                    Email: ${escapeHTML(item.email)}<br>
                    Status: Pending Approval
                </p>

                <div class="form-actions">
                    <button
                        class="primary-btn"
                        type="button"
                        data-approve="${escapeHTML(item.id)}">
                        Approve
                    </button>

                    <button
                        class="secondary-btn"
                        type="button"
                        data-reject="${escapeHTML(item.id)}">
                        Reject
                    </button>
                </div>
            </div>
        `).join("");

    } catch (error) {

        console.error("Application loading error:", error);
    }
}

// =====================================
// ADMIN APPROVE / REJECT APPLICATION
// =====================================

$("adminArea").addEventListener("click", async event => {

    const approveButton = event.target.closest("[data-approve]");
    const rejectButton = event.target.closest("[data-reject]");

    if (approveButton) {

        const uid = approveButton.dataset.approve;

        const roomInput = prompt(
            "Enter the student's room number (1-16):"
        );

        if (roomInput === null) return;

        const room = Number(roomInput);

        if (!Number.isInteger(room) || room < 1 || room > 16) {
            alert("Invalid room number.");
            return;
        }

        try {

            const applicationRef = doc(db, "applications", uid);
            const applicationSnap = await getDoc(applicationRef);

            if (!applicationSnap.exists()) {
                alert("Application not found.");
                return;
            }

            const application = applicationSnap.data();

            const duplicate = students.some(student =>
                String(student.studentId).toLowerCase() ===
                String(application.studentId).toLowerCase()
            );

            if (duplicate) {
                alert("This Student ID already exists.");
                return;
            }

            // Create approved Student profile
            await setDoc(doc(db, "students", uid), {
                name: application.name,
                studentId: application.studentId,
                room: room,
                phone: "",
                email: application.email,
                ownerUid: uid,
                approved: true,
                createdAt: serverTimestamp()
            });

            // Update application status
            await updateDoc(applicationRef, {
                status: "approved",
                approvedAt: serverTimestamp()
            });

            alert("Student approved successfully!");

            await loadStudents();
            await loadApplications();

        } catch (error) {

            alert("Approval failed: " + error.message);
        }
    }

    if (rejectButton) {

        const uid = rejectButton.dataset.reject;

        if (!confirm("Reject this student application?")) return;

        try {

            await updateDoc(
                doc(db, "applications", uid),
                {
                    status: "rejected",
                    rejectedAt: serverTimestamp()
                }
            );

            alert("Application rejected.");

            await loadApplications();

        } catch (error) {

            alert("Rejection failed: " + error.message);
        }
    }
});

// =====================================
// STUDENT UPDATE OWN PROFILE
// =====================================

studentProfileForm.addEventListener("submit", async event => {

    event.preventDefault();

    if (!currentUser || !isApprovedStudent) {
        alert("Your account is not approved.");
        return;
    }

    const name = $("profileName").value.trim();
    const room = Number($("profileRoom").value);
    const phone = $("profilePhone").value.trim();

    if (!name || !Number.isInteger(room) || room < 1 || room > 16) {
        alert("Please enter valid information.");
        return;
    }

    try {

        await updateDoc(
            doc(db, "students", currentUser.uid),
            {
                name,
                room,
                phone,
                updatedAt: serverTimestamp()
            }
        );

        alert("Your information updated successfully!");

        await loadStudents();

    } catch (error) {

        alert("Update failed: " + error.message);
    }
});

// =====================================
// LOAD STUDENTS
// =====================================

async function loadStudents() {

    try {

        const snapshot = await getDocs(
            collection(db, "students")
        );

        students = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        $("totalStudents").textContent = students.length;

        updateRoomCounts();
        renderStudents(students);

    } catch (error) {

        studentList.innerHTML =
            '<p class="empty">Could not load student information. Check Firestore Rules.</p>';

        console.error("Student loading error:", error);
    }
}

// =====================================
// ROOM COUNTS
// =====================================

function updateRoomCounts() {

    for (let i = 1; i <= 16; i++) {

        const count = students.filter(
            student => Number(student.room) === i
        ).length;

        $("roomCount" + i).textContent =
            count + " Students";
    }
}

// =====================================
// DISPLAY STUDENTS
// =====================================

function renderStudents(data) {

    if (data.length === 0) {

        studentList.innerHTML =
            '<p class="empty">No students found.</p>';

        return;
    }

    studentList.innerHTML = data.map(student => `

        <div class="student-card">

            <h4>
                <i class="fa-solid fa-user"></i>
                ${escapeHTML(student.name)}
            </h4>

            <p>
                Student ID: ${escapeHTML(student.studentId)}<br>
                Room: ${escapeHTML(student.room)}<br>
                Phone: ${escapeHTML(student.phone || "Not provided")}
            </p>

            ${
                isAdmin
                ? `
                <div class="form-actions">

                    <button
                        class="secondary-btn"
                        type="button"
                        data-edit="${escapeHTML(student.id)}">
                        Edit
                    </button>

                    <button
                        class="secondary-btn"
                        type="button"
                        data-delete="${escapeHTML(student.id)}">
                        Delete
                    </button>

                </div>
                `
                : ""
            }

        </div>

    `).join("");
}

// =====================================
// ADMIN EDIT / DELETE STUDENTS
// =====================================

studentList.addEventListener("click", async event => {

    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (!isAdmin) return;

    if (editButton) {

        const id = editButton.dataset.edit;

        const student = students.find(item => item.id === id);

        if (!student) return;

        const name = prompt("Student Name:", student.name);
        if (name === null) return;

        const roomInput = prompt("Room Number:", student.room);
        if (roomInput === null) return;

        const room = Number(roomInput);

        if (!Number.isInteger(room) || room < 1 || room > 16) {
            alert("Invalid room number.");
            return;
        }

        const phone = prompt(
            "Phone Number:",
            student.phone || ""
        );

        if (phone === null) return;

        try {

            await updateDoc(doc(db, "students", id), {
                name: name.trim(),
                room,
                phone: phone.trim(),
                updatedAt: serverTimestamp()
            });

            alert("Student information updated!");

            await loadStudents();

        } catch (error) {

            alert("Edit failed: " + error.message);
        }
    }

    if (deleteButton) {

        const id = deleteButton.dataset.delete;

        if (!confirm("Are you sure you want to delete this student?")) {
            return;
        }

        try {

            await deleteDoc(doc(db, "students", id));

            alert("Student deleted successfully!");

            await loadStudents();

        } catch (error) {

            alert("Delete failed: " + error.message);
        }
    }
});

// =====================================
// SHOW ROOM STUDENTS
// =====================================

function showRoom(roomNumber) {

    selectedRoom = roomNumber;

    document.querySelectorAll(".room").forEach(room => {

        room.classList.toggle(
            "selected",
            Number(room.dataset.room) === roomNumber
        );

    });

    const result = students.filter(
        student => Number(student.room) === roomNumber
    );

    studentHeading.textContent =
        `Room ${roomNumber} Students`;

    searchInput.value = "";

    renderStudents(result);

    studentList.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// =====================================
// SEARCH STUDENTS
// =====================================

function searchStudents() {

    const value = searchInput.value.trim().toLowerCase();

    selectedRoom = null;

    document.querySelectorAll(".room").forEach(room => {
        room.classList.remove("selected");
    });

    if (!value) {

        studentHeading.textContent = "All Students";

        renderStudents(students);

        return;
    }

    const result = students.filter(student =>

        String(student.name || "").toLowerCase().includes(value) ||

        String(student.studentId || "").toLowerCase().includes(value) ||

        String(student.room || "").includes(value)

    );

    studentHeading.textContent = "Search Results";

    renderStudents(result);
}

$("searchButton").addEventListener("click", searchStudents);

searchInput.addEventListener("keydown", event => {

    if (event.key === "Enter") {
        searchStudents();
    }

});
