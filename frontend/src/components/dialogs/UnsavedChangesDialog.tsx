import React from 'react';

interface Props {
  onCancel: () => void;
  onDiscard: () => void;
  onSave: () => void;
}

/** Asked before leaving a map with unsaved changes for another one. */
export const UnsavedChangesDialog: React.FC<Props> = ({ onCancel, onDiscard, onSave }) => (
  <div className="dialog-backdrop" style={{ zIndex: 3000 }}>
    <div className="dialog" style={{ minWidth: 300 }}>
      <div className="dialog-title">Unsaved Changes</div>
      <p style={{ marginBottom: 16, color: '#aaa', fontSize: 13 }}>
        You have unsaved changes. Save before navigating?
      </p>
      <div className="dialog-buttons">
        <button className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-secondary" onClick={onDiscard}>Discard</button>
        <button className="btn-primary" onClick={onSave}>Save &amp; Navigate</button>
      </div>
    </div>
  </div>
);
