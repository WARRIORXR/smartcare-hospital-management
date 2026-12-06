/**
 * src/utils/blood.js
 * ------------------
 * The choices shared by every blood request form.
 */

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

export const URGENCY = [
  { id: 'normal', label: 'Normal' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'emergency', label: 'Emergency' },
];

export const PURPOSES = [
  { id: 'surgery', label: 'Surgery' },
  { id: 'accident', label: 'Accident or trauma' },
  { id: 'anemia', label: 'Severe anaemia' },
  { id: 'thalassemia', label: 'Thalassemia' },
  { id: 'maternity', label: 'Childbirth' },
  { id: 'other', label: 'Other' },
];
