(() => {
  "use strict";

  const IST_TIMEZONE = "Asia/Kolkata";
  const BOOKING_WINDOW_DAYS = 90;

  const availabilityForm = document.getElementById("availability-form");
  const dateInput = document.getElementById("booking-date");
  const guestsSelect = document.getElementById("booking-guests");
  const findTableBtn = document.getElementById("find-table-btn");

  const availabilityFeedback = document.getElementById("availability-feedback");
  const slotsPanel = document.getElementById("slots-panel");
  const slotsMeta = document.getElementById("slots-meta");
  const slotsContainer = document.getElementById("slots-container");

  const detailsForm = document.getElementById("details-form");
  const selectedSlotSummary = document.getElementById("selected-slot-summary");
  const guestNameInput = document.getElementById("guest-name");
  const guestEmailInput = document.getElementById("guest-email");
  const guestNotesInput = document.getElementById("guest-notes");
  const notesCounter = document.getElementById("notes-counter");
  const bookingErrorBanner = document.getElementById("booking-error-banner");
  const confirmBookingBtn = document.getElementById("confirm-booking-btn");

  const confirmationPanel = document.getElementById("confirmation-panel");
  const confirmReference = document.getElementById("confirm-reference");
  const copyRefBtn = document.getElementById("copy-ref-btn");
  const confirmDate = document.getElementById("confirm-date");
  const confirmTime = document.getElementById("confirm-time");
  const confirmGuests = document.getElementById("confirm-guests");
  const confirmTable = document.getElementById("confirm-table");
  const confirmName = document.getElementById("confirm-name");
  const confirmEmail = document.getElementById("confirm-email");
  const confirmNotesRow = document.getElementById("confirm-notes-row");
  const confirmNotes = document.getElementById("confirm-notes");
  const newBookingBtn = document.getElementById("new-booking-btn");

  const fieldErrors = {
    name: document.getElementById("error-name"),
    email: document.getElementById("error-email"),
    notes: document.getElementById("error-notes"),
  };

  const state = {
    date: "",
    guests: 2,
    selectedTime: "",
    selectedLabel: "",
  };

  function getIstTodayString() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: IST_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }

  function addDaysToIsoDate(isoDate, days) {
    const [year, month, day] = isoDate.split("-").map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day + days));
    return utcDate.toISOString().slice(0, 10);
  }

  function formatDisplayDate(isoDate) {
    const [year, month, day] = isoDate.split("-").map(Number);
    const dateObj = new Date(Date.UTC(year, month - 1, day));
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "UTC",
      weekday: "short",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(dateObj);
  }

  function formatSlotLabel(time24) {
    const [hourStr, minuteStr] = time24.split(":");
    const hour = Number(hourStr);
    const suffix = hour >= 12 ? "PM" : "AM";
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${hour12}:${minuteStr} ${suffix}`;
  }

  function setFeedback(element, message, isError = false) {
    if (!message) {
      element.hidden = true;
      element.textContent = "";
      element.classList.remove("feedback-error");
      return;
    }
    element.textContent = message;
    element.classList.toggle("feedback-error", isError);
    element.hidden = false;
  }

  function clearFieldErrors() {
    const inputs = {
      name: guestNameInput,
      email: guestEmailInput,
      notes: guestNotesInput,
    };
    Object.keys(fieldErrors).forEach((key) => {
      fieldErrors[key].hidden = true;
      fieldErrors[key].textContent = "";
      inputs[key].setAttribute("aria-invalid", "false");
    });
    setFeedback(bookingErrorBanner, "");
  }

  function showFieldError(field, message) {
    const inputs = {
      name: guestNameInput,
      email: guestEmailInput,
      notes: guestNotesInput,
    };
    if (fieldErrors[field]) {
      fieldErrors[field].textContent = message;
      fieldErrors[field].hidden = false;
      inputs[field].setAttribute("aria-invalid", "true");
    }
  }

  function resetSelection() {
    state.selectedTime = "";
    state.selectedLabel = "";
    detailsForm.hidden = true;
    clearFieldErrors();
  }

  function renderSlots(slots) {
    slotsContainer.innerHTML = "";

    if (!slots.length) {
      slotsPanel.hidden = true;
      resetSelection();
      setFeedback(
        availabilityFeedback,
        "No tables are available for this date and party size. Try another date or party size."
      );
      return;
    }

    setFeedback(availabilityFeedback, "");
    const grouped = { Lunch: [], Dinner: [] };
    slots.forEach((slot) => {
      if (grouped[slot.service]) {
        grouped[slot.service].push(slot);
      } else {
        grouped[slot.service] = [slot];
      }
    });

    Object.entries(grouped).forEach(([serviceName, serviceSlots]) => {
      if (!serviceSlots.length) return;
      const groupWrap = document.createElement("div");

      const groupTitle = document.createElement("p");
      groupTitle.className = "slot-group-title";
      groupTitle.textContent = `${serviceName} (IST)`;
      groupWrap.appendChild(groupTitle);

      const grid = document.createElement("div");
      grid.className = "slot-grid";

      serviceSlots.forEach((slot) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "slot-btn";
        btn.textContent = slot.label || formatSlotLabel(slot.time);
        btn.dataset.time = slot.time;
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("click", () => selectSlot(slot.time, btn.textContent, btn));
        grid.appendChild(btn);
      });

      groupWrap.appendChild(grid);
      slotsContainer.appendChild(groupWrap);
    });

    const guestWord = state.guests === 1 ? "guest" : "guests";
    slotsMeta.textContent = `${formatDisplayDate(state.date)} · ${state.guests} ${guestWord}`;
    slotsPanel.hidden = false;
  }

  function selectSlot(timeValue, labelText, clickedBtn) {
    state.selectedTime = timeValue;
    state.selectedLabel = labelText;

    slotsContainer.querySelectorAll(".slot-btn").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn === clickedBtn ? "true" : "false");
    });

    const guestWord = state.guests === 1 ? "guest" : "guests";
    selectedSlotSummary.textContent = `${formatDisplayDate(state.date)} · ${labelText} IST · ${state.guests} ${guestWord}`;
    clearFieldErrors();
    detailsForm.hidden = false;
    guestNameInput.focus();
  }

  async function fetchAvailability(event) {
    if (event) event.preventDefault();

    const chosenDate = dateInput.value;
    const chosenGuests = Number.parseInt(guestsSelect.value, 10);

    if (!chosenDate) {
      setFeedback(availabilityFeedback, "Please select a reservation date.", true);
      dateInput.focus();
      return;
    }

    if (chosenDate < dateInput.min || chosenDate > dateInput.max) {
      setFeedback(
        availabilityFeedback,
        "Please choose a date between today and 90 days ahead (IST).",
        true
      );
      dateInput.focus();
      return;
    }

    state.date = chosenDate;
    state.guests = chosenGuests;
    confirmationPanel.hidden = true;
    availabilityForm.hidden = false;
    resetSelection();

    findTableBtn.disabled = true;
    findTableBtn.textContent = "Checking...";
    setFeedback(availabilityFeedback, "Checking available tables...");

    try {
      const params = new URLSearchParams({
        date: chosenDate,
        guests: String(chosenGuests),
      });
      const response = await fetch(`/api/availability?${params.toString()}`, {
        headers: { Accept: "application/json" },
      });
      const data = await response.json();

      if (!response.ok) {
        slotsPanel.hidden = true;
        const firstFieldErr =
          data.errors && Object.values(data.errors)[0] && Object.values(data.errors)[0][0];
        setFeedback(
          availabilityFeedback,
          firstFieldErr || data.error || "Unable to check availability right now.",
          true
        );
        return;
      }

      renderSlots(Array.isArray(data.slots) ? data.slots : []);
    } catch {
      slotsPanel.hidden = true;
      setFeedback(
        availabilityFeedback,
        "Unable to reach the reservation server. Please try again shortly.",
        true
      );
    } finally {
      findTableBtn.disabled = false;
      findTableBtn.textContent = "Find a table";
    }
  }

  function validateCustomerDetails() {
    clearFieldErrors();
    let valid = true;

    const name = guestNameInput.value.trim();
    const email = guestEmailInput.value.trim();
    const notes = guestNotesInput.value.trim();

    if (!name) {
      showFieldError("name", "Please enter your full name.");
      valid = false;
    } else if (name.length > 100) {
      showFieldError("name", "Full name must be 100 characters or fewer.");
      valid = false;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      showFieldError("email", "Please enter your email address.");
      valid = false;
    } else if (email.length > 254 || !emailPattern.test(email)) {
      showFieldError("email", "Please enter a valid email address.");
      valid = false;
    }

    if (notes.length > 500) {
      showFieldError("notes", "Special requests must be 500 characters or fewer.");
      valid = false;
    }

    return valid;
  }

  async function submitReservation(event) {
    event.preventDefault();

    if (!state.selectedTime) {
      setFeedback(bookingErrorBanner, "Please select an available time slot first.", true);
      return;
    }

    if (!validateCustomerDetails()) {
      return;
    }

    confirmBookingBtn.disabled = true;
    confirmBookingBtn.textContent = "Confirming...";

    try {
      const response = await fetch("/api/reservations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          date: state.date,
          time: state.selectedTime,
          guests: state.guests,
          name: guestNameInput.value.trim(),
          email: guestEmailInput.value.trim(),
          notes: guestNotesInput.value.trim(),
        }),
      });

      const data = await response.json();

      if (response.status === 409) {
        setFeedback(
          bookingErrorBanner,
          data.error || "That time slot was just reserved. Please choose another available time.",
          true
        );
        // Refresh slots so the UI reflects live remaining availability
        const refreshParams = new URLSearchParams({
          date: state.date,
          guests: String(state.guests),
        });
        const refreshRes = await fetch(`/api/availability?${refreshParams.toString()}`);
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          renderSlots(Array.isArray(refreshData.slots) ? refreshData.slots : []);
        }
        return;
      }

      if (!response.ok) {
        if (data.errors && typeof data.errors === "object") {
          Object.entries(data.errors).forEach(([field, messages]) => {
            if (fieldErrors[field] && Array.isArray(messages) && messages.length) {
              showFieldError(field, messages[0]);
            }
          });
        }
        setFeedback(
          bookingErrorBanner,
          data.error || "Please review your reservation details and try again.",
          true
        );
        return;
      }

      showConfirmation(data);
    } catch {
      setFeedback(
        bookingErrorBanner,
        "Unable to confirm your reservation right now. Please try again.",
        true
      );
    } finally {
      confirmBookingBtn.disabled = false;
      confirmBookingBtn.textContent = "Confirm reservation";
    }
  }

  function showConfirmation(reservation) {
    availabilityForm.hidden = true;
    slotsPanel.hidden = true;
    detailsForm.hidden = true;
    setFeedback(availabilityFeedback, "");

    confirmReference.textContent = reservation.reference;
    confirmDate.textContent = formatDisplayDate(reservation.date);
    confirmTime.textContent = `${formatSlotLabel(reservation.time)} (IST)`;
    const guestWord = reservation.guests === 1 ? "guest" : "guests";
    confirmGuests.textContent = `${reservation.guests} ${guestWord}`;
    confirmTable.textContent = `Table ${reservation.table_number}`;
    confirmName.textContent = reservation.name;
    confirmEmail.textContent = reservation.email;

    if (reservation.notes) {
      confirmNotes.textContent = reservation.notes;
      confirmNotesRow.hidden = false;
    } else {
      confirmNotes.textContent = "";
      confirmNotesRow.hidden = true;
    }

    confirmationPanel.hidden = false;
    confirmationPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function resetForNewBooking() {
    confirmationPanel.hidden = true;
    availabilityForm.hidden = false;
    detailsForm.reset();
    notesCounter.textContent = "0 / 500";
    resetSelection();
    fetchAvailability();
  }

  function initDateBounds() {
    const todayIst = getIstTodayString();
    const maxIst = addDaysToIsoDate(todayIst, BOOKING_WINDOW_DAYS);
    dateInput.min = todayIst;
    dateInput.max = maxIst;
    dateInput.value = todayIst;
    state.date = todayIst;
  }

  guestNotesInput.addEventListener("input", () => {
    notesCounter.textContent = `${guestNotesInput.value.length} / 500`;
  });

  dateInput.addEventListener("change", () => {
    slotsPanel.hidden = true;
    resetSelection();
    setFeedback(availabilityFeedback, "");
  });

  guestsSelect.addEventListener("change", () => {
    slotsPanel.hidden = true;
    resetSelection();
    setFeedback(availabilityFeedback, "");
  });

  copyRefBtn.addEventListener("click", async () => {
    const refText = confirmReference.textContent.trim();
    if (!refText || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(refText);
      copyRefBtn.textContent = "Copied";
      setTimeout(() => {
        copyRefBtn.textContent = "Copy";
      }, 2000);
    } catch {
      // Clipboard write optional
    }
  });

  availabilityForm.addEventListener("submit", fetchAvailability);
  detailsForm.addEventListener("submit", submitReservation);
  newBookingBtn.addEventListener("click", resetForNewBooking);

  initDateBounds();
})();
