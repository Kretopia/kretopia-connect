/** The fields of the opportunity form (title, type, location, compensation, description, skills), filled with invented values. */
export const OpportunityPreview = () => (
  <div className="kt-opp" role="img" aria-label="Illustrative preview of the opportunity form with sample values: a title, a type, a location, a compensation, a description and required skills">
    <div className="kt-opp-top" aria-hidden="true">
      <b>Post an opportunity</b>
      <span className="kt-opp-demo">Demo</span>
    </div>
    <div aria-hidden="true" className="kt-opp-f">
      <small>Title</small>
      <span>Video editor for a music video</span>
    </div>
    <div aria-hidden="true" className="kt-opp-3">
      {[["Type", "Paid job"], ["Location", "Remote"], ["Compensation", "£500–1,000"]].map(([label, value]) => (
        <div className="kt-opp-f" key={label}>
          <small>{label}</small>
          <span>{value}</span>
        </div>
      ))}
    </div>
    <div aria-hidden="true" className="kt-opp-f">
      <small>Description</small>
      <span>Edit a three-minute music video from supplied footage.</span>
    </div>
    <div aria-hidden="true" className="kt-opp-f">
      <small>Required skills</small>
      <div className="kt-opp-chips">
        {["Video editing", "Colour grading", "Motion graphics"].map((skill) => (
          <span key={skill}>{skill}</span>
        ))}
      </div>
    </div>
  </div>
);
