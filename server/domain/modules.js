// Converted from the original PHP module definitions. References use Firestore string IDs.
export const modules = {
    "barangays":  {
                      "title":  "Barangay Profiles",
                      "roles":  [
                                    "super_admin",
                                    "mdrrmo_admin"
                                ],
                      "columns":  {
                                      "name":  "Barangay",
                                      "code":  "Code",
                                      "contact_person":  "Contact Person",
                                      "contact_number":  "Contact Number",
                                      "population_estimate":  "Estimated Population",
                                      "status":  "Status"
                                  },
                      "fields":  {
                                     "name":  {
                                                  "label":  "Barangay Name",
                                                  "type":  "text",
                                                  "required":  true
                                              },
                                     "code":  {
                                                  "label":  "Code",
                                                  "type":  "text"
                                              },
                                     "address":  {
                                                     "label":  "Address",
                                                     "type":  "text"
                                                 },
                                     "contact_person":  {
                                                            "label":  "Contact Person",
                                                            "type":  "text"
                                                        },
                                     "contact_number":  {
                                                            "label":  "Contact Number",
                                                            "type":  "text"
                                                        },
                                     "population_estimate":  {
                                                                 "label":  "Estimated Population",
                                                                 "type":  "number",
                                                                 "min":  0
                                                             },
                                     "latitude":  {
                                                      "label":  "Latitude",
                                                      "type":  "number",
                                                      "step":  "any",
                                                      "min":  "-90",
                                                      "max":  90
                                                  },
                                     "longitude":  {
                                                       "label":  "Longitude",
                                                       "type":  "number",
                                                       "step":  "any",
                                                       "min":  "-180",
                                                       "max":  180
                                                   },
                                     "geographic_description":  {
                                                                    "label":  "Geographic Description",
                                                                    "type":  "textarea"
                                                                },
                                     "status":  {
                                                    "label":  "Status",
                                                    "type":  "select",
                                                    "options":  [
                                                                    "Active",
                                                                    "Archived"
                                                                ]
                                                }
                                 },
                      "key":  "barangays",
                      "collection":  "barangays",
                      "barangayScoped":  false
                  },
    "population":  {
                       "title":  "Vulnerable Population Records",
                       "roles":  [
                                     "super_admin",
                                     "mdrrmo_admin",
                                     "evaluator",
                                     "barangay_officer"
                                 ],
                       "columns":  {
                                       "barangay":  "Barangay",
                                       "period":  "Period",
                                       "population_total":  "Population",
                                       "households":  "Households",
                                       "families_at_risk":  "Families at Risk",
                                       "senior_citizens":  "Senior",
                                       "pwd_count":  "PWD",
                                       "children_count":  "Children"
                                   },
                       "fields":  {
                                      "barangay_id":  {
                                                          "label":  "Barangay",
                                                          "type":  "reference",
                                                          "barangay_limited":  true,
                                                          "references":  {
                                                                             "collection":  "barangays",
                                                                             "labelField":  "name"
                                                                         },
                                                          "required":  true
                                                      },
                                      "assessment_period_id":  {
                                                                   "label":  "Assessment Period",
                                                                   "type":  "reference",
                                                                   "references":  {
                                                                                      "collection":  "assessment_periods",
                                                                                      "labelField":  "name"
                                                                                  },
                                                                   "required":  true
                                                               },
                                      "population_total":  {
                                                               "label":  "Total Population",
                                                               "type":  "number",
                                                               "min":  0
                                                           },
                                      "households":  {
                                                         "label":  "Households",
                                                         "type":  "number",
                                                         "min":  0
                                                     },
                                      "families_at_risk":  {
                                                               "label":  "Families in Hazard-Prone Areas",
                                                               "type":  "number",
                                                               "min":  0
                                                           },
                                      "senior_citizens":  {
                                                              "label":  "Senior Citizens",
                                                              "type":  "number",
                                                              "min":  0
                                                          },
                                      "pwd_count":  {
                                                        "label":  "Persons with Disabilities",
                                                        "type":  "number",
                                                        "min":  0
                                                    },
                                      "children_count":  {
                                                             "label":  "Children",
                                                             "type":  "number",
                                                             "min":  0
                                                         },
                                      "pregnant_women":  {
                                                             "label":  "Pregnant Women",
                                                             "type":  "number",
                                                             "min":  0
                                                         },
                                      "bedridden_residents":  {
                                                                  "label":  "Bedridden Residents",
                                                                  "type":  "number",
                                                                  "min":  0
                                                              },
                                      "remarks":  {
                                                      "label":  "Remarks",
                                                      "type":  "textarea"
                                                  }
                                  },
                       "key":  "population",
                       "collection":  "barangay_population",
                       "barangayScoped":  true
                   },
    "hazards":  {
                    "title":  "Hazard and Exposure Records",
                    "roles":  [
                                  "super_admin",
                                  "mdrrmo_admin",
                                  "evaluator",
                                  "barangay_officer"
                              ],
                    "columns":  {
                                    "barangay":  "Barangay",
                                    "hazard_type":  "Hazard",
                                    "location_description":  "Location",
                                    "severity_score":  "Severity",
                                    "likelihood_score":  "Likelihood",
                                    "estimated_affected_population":  "Affected Population",
                                    "validation_status":  "Validation"
                                },
                    "fields":  {
                                   "barangay_id":  {
                                                       "label":  "Barangay",
                                                       "type":  "reference",
                                                       "barangay_limited":  true,
                                                       "references":  {
                                                                          "collection":  "barangays",
                                                                          "labelField":  "name"
                                                                      },
                                                       "required":  true
                                                   },
                                   "hazard_type_id":  {
                                                          "label":  "Hazard Type",
                                                          "type":  "reference",
                                                          "references":  {
                                                                             "collection":  "hazard_types",
                                                                             "labelField":  "name"
                                                                         },
                                                          "required":  true
                                                      },
                                   "location_description":  {
                                                                "label":  "Location / Area",
                                                                "type":  "text"
                                                            },
                                   "description":  {
                                                       "label":  "Description",
                                                       "type":  "textarea"
                                                   },
                                   "severity_score":  {
                                                          "label":  "Severity Score: 1 to 5",
                                                          "type":  "number",
                                                          "min":  1,
                                                          "max":  5
                                                      },
                                   "likelihood_score":  {
                                                            "label":  "Likelihood Score: 1 to 5",
                                                            "type":  "number",
                                                            "min":  1,
                                                            "max":  5
                                                        },
                                   "estimated_affected_population":  {
                                                                         "label":  "Estimated Affected Population",
                                                                         "type":  "number",
                                                                         "min":  0
                                                                     },
                                   "latitude":  {
                                                    "label":  "Latitude",
                                                    "type":  "number",
                                                    "step":  "any",
                                                    "min":  "-90",
                                                    "max":  90
                                                },
                                   "longitude":  {
                                                     "label":  "Longitude",
                                                     "type":  "number",
                                                     "step":  "any",
                                                     "min":  "-180",
                                                     "max":  180
                                                 },
                                   "validation_status":  {
                                                             "label":  "Validation Status",
                                                             "type":  "select",
                                                             "options":  [
                                                                             "Pending",
                                                                             "Validated",
                                                                             "Rejected"
                                                                         ]
                                                         }
                               },
                    "key":  "hazards",
                    "collection":  "barangay_hazards",
                    "barangayScoped":  true
                },
    "incidents":  {
                      "title":  "Historical Disaster Incidents",
                      "roles":  [
                                    "super_admin",
                                    "mdrrmo_admin",
                                    "evaluator",
                                    "barangay_officer"
                                ],
                      "columns":  {
                                      "incident_title":  "Incident",
                                      "incident_type":  "Type",
                                      "barangay":  "Barangay",
                                      "incident_date":  "Date",
                                      "severity_score":  "Severity",
                                      "affected_families":  "Families",
                                      "displaced_individuals":  "Displaced",
                                      "status":  "Status"
                                  },
                      "fields":  {
                                     "incident_title":  {
                                                            "label":  "Incident Title",
                                                            "type":  "text",
                                                            "required":  true
                                                        },
                                     "hazard_type_id":  {
                                                            "label":  "Hazard Type",
                                                            "type":  "reference",
                                                            "references":  {
                                                                               "collection":  "hazard_types",
                                                                               "labelField":  "name"
                                                                           },
                                                            "required":  true
                                                        },
                                     "barangay_id":  {
                                                         "label":  "Barangay",
                                                         "type":  "reference",
                                                         "barangay_limited":  true,
                                                         "references":  {
                                                                            "collection":  "barangays",
                                                                            "labelField":  "name"
                                                                        },
                                                         "required":  true
                                                     },
                                     "incident_date":  {
                                                           "label":  "Date of Occurrence",
                                                           "type":  "date"
                                                       },
                                     "description":  {
                                                         "label":  "Description",
                                                         "type":  "textarea"
                                                     },
                                     "severity_score":  {
                                                            "label":  "Severity: 1 to 5",
                                                            "type":  "number",
                                                            "min":  1,
                                                            "max":  5
                                                        },
                                     "affected_families":  {
                                                               "label":  "Affected Families",
                                                               "type":  "number",
                                                               "min":  0
                                                           },
                                     "displaced_individuals":  {
                                                                   "label":  "Displaced Individuals",
                                                                   "type":  "number",
                                                                   "min":  0
                                                               },
                                     "casualties":  {
                                                        "label":  "Casualties",
                                                        "type":  "number",
                                                        "min":  0
                                                    },
                                     "damaged_houses":  {
                                                            "label":  "Damaged Houses",
                                                            "type":  "number",
                                                            "min":  0
                                                        },
                                     "response_actions":  {
                                                              "label":  "Response Actions",
                                                              "type":  "textarea"
                                                          },
                                     "status":  {
                                                    "label":  "Status",
                                                    "type":  "select",
                                                    "options":  [
                                                                    "Recorded",
                                                                    "Verified",
                                                                    "Closed"
                                                                ]
                                                }
                                 },
                      "key":  "incidents",
                      "collection":  "incidents",
                      "barangayScoped":  true
                  },
    "evacuation_centers":  {
                               "title":  "Evacuation Centers",
                               "roles":  [
                                             "super_admin",
                                             "mdrrmo_admin",
                                             "evaluator",
                                             "barangay_officer"
                                         ],
                               "columns":  {
                                               "name":  "Center",
                                               "barangay":  "Barangay",
                                               "address":  "Address",
                                               "maximum_capacity":  "Maximum Capacity",
                                               "usable_capacity":  "Usable Capacity",
                                               "status":  "Status",
                                               "contact_person":  "Contact Person"
                                           },
                               "fields":  {
                                              "name":  {
                                                           "label":  "Center Name",
                                                           "type":  "text",
                                                           "required":  true
                                                       },
                                              "barangay_id":  {
                                                                  "label":  "Barangay",
                                                                  "type":  "reference",
                                                                  "barangay_limited":  true,
                                                                  "references":  {
                                                                                     "collection":  "barangays",
                                                                                     "labelField":  "name"
                                                                                 },
                                                                  "required":  true
                                                              },
                                              "address":  {
                                                              "label":  "Address",
                                                              "type":  "text"
                                                          },
                                              "latitude":  {
                                                               "label":  "Latitude",
                                                               "type":  "number",
                                                               "step":  "any",
                                                               "min":  "-90",
                                                               "max":  90
                                                           },
                                              "longitude":  {
                                                                "label":  "Longitude",
                                                                "type":  "number",
                                                                "step":  "any",
                                                                "min":  "-180",
                                                                "max":  180
                                                            },
                                              "contact_person":  {
                                                                     "label":  "Contact Person",
                                                                     "type":  "text"
                                                                 },
                                              "contact_number":  {
                                                                     "label":  "Contact Number",
                                                                     "type":  "text"
                                                                 },
                                              "building_type":  {
                                                                    "label":  "Building Type",
                                                                    "type":  "text"
                                                                },
                                              "maximum_capacity":  {
                                                                       "label":  "Maximum Capacity",
                                                                       "type":  "number",
                                                                       "min":  0
                                                                   },
                                              "usable_capacity":  {
                                                                      "label":  "Usable Capacity",
                                                                      "type":  "number",
                                                                      "min":  0
                                                                  },
                                              "facilities":  {
                                                                 "label":  "Facilities / Accessibility",
                                                                 "type":  "textarea"
                                                             },
                                              "status":  {
                                                             "label":  "Status",
                                                             "type":  "select",
                                                             "options":  [
                                                                             "Available",
                                                                             "Limited",
                                                                             "Full",
                                                                             "Temporarily Closed",
                                                                             "Under Inspection"
                                                                         ]
                                                         }
                                          },
                               "key":  "evacuation_centers",
                               "collection":  "evacuation_centers",
                               "barangayScoped":  true
                           },
    "equipment":  {
                      "title":  "Emergency Equipment Inventory",
                      "roles":  [
                                    "super_admin",
                                    "mdrrmo_admin",
                                    "evaluator",
                                    "barangay_officer"
                                ],
                      "columns":  {
                                      "barangay":  "Barangay",
                                      "equipment_category":  "Category",
                                      "equipment_name":  "Equipment",
                                      "quantity":  "Quantity",
                                      "usable_quantity":  "Usable",
                                      "required_quantity":  "Required",
                                      "condition_status":  "Condition",
                                      "last_inspection_date":  "Last Inspection"
                                  },
                      "fields":  {
                                     "barangay_id":  {
                                                         "label":  "Barangay",
                                                         "type":  "reference",
                                                         "barangay_limited":  true,
                                                         "references":  {
                                                                            "collection":  "barangays",
                                                                            "labelField":  "name"
                                                                        },
                                                         "required":  true
                                                     },
                                     "equipment_category_id":  {
                                                                   "label":  "Category",
                                                                   "type":  "reference",
                                                                   "references":  {
                                                                                      "collection":  "equipment_categories",
                                                                                      "labelField":  "name"
                                                                                  },
                                                                   "required":  true
                                                               },
                                     "equipment_name":  {
                                                            "label":  "Equipment Name",
                                                            "type":  "text"
                                                        },
                                     "quantity":  {
                                                      "label":  "Total Quantity",
                                                      "type":  "number",
                                                      "min":  0
                                                  },
                                     "usable_quantity":  {
                                                             "label":  "Usable Quantity",
                                                             "type":  "number",
                                                             "min":  0
                                                         },
                                     "required_quantity":  {
                                                               "label":  "Required Quantity",
                                                               "type":  "number",
                                                               "min":  0
                                                           },
                                     "storage_location":  {
                                                              "label":  "Storage Location",
                                                              "type":  "text"
                                                          },
                                     "condition_status":  {
                                                              "label":  "Condition",
                                                              "type":  "select",
                                                              "options":  [
                                                                              "Good",
                                                                              "Needs Repair",
                                                                              "Damaged",
                                                                              "Unavailable"
                                                                          ]
                                                          },
                                     "acquisition_date":  {
                                                              "label":  "Acquisition Date",
                                                              "type":  "date"
                                                          },
                                     "last_inspection_date":  {
                                                                  "label":  "Last Inspection",
                                                                  "type":  "date"
                                                              },
                                     "remarks":  {
                                                     "label":  "Remarks",
                                                     "type":  "textarea"
                                                 }
                                 },
                      "key":  "equipment",
                      "collection":  "equipment_inventory",
                      "barangayScoped":  true
                  },
    "responders":  {
                       "title":  "Responders and Volunteers",
                       "roles":  [
                                     "super_admin",
                                     "mdrrmo_admin",
                                     "evaluator",
                                     "barangay_officer"
                                 ],
                       "columns":  {
                                       "full_name":  "Name",
                                       "barangay":  "Barangay",
                                       "team_type":  "Team",
                                       "contact_number":  "Contact",
                                       "training_received":  "Training",
                                       "availability_status":  "Availability"
                                   },
                       "fields":  {
                                      "barangay_id":  {
                                                          "label":  "Barangay",
                                                          "type":  "reference",
                                                          "barangay_limited":  true,
                                                          "references":  {
                                                                             "collection":  "barangays",
                                                                             "labelField":  "name"
                                                                         },
                                                          "required":  true
                                                      },
                                      "full_name":  {
                                                        "label":  "Full Name",
                                                        "type":  "text",
                                                        "required":  true
                                                    },
                                      "contact_number":  {
                                                             "label":  "Contact Number",
                                                             "type":  "text"
                                                         },
                                      "team_type":  {
                                                        "label":  "Response Team",
                                                        "type":  "select",
                                                        "options":  [
                                                                        "Search and Rescue",
                                                                        "First Aid and Medical",
                                                                        "Evacuation",
                                                                        "Communication",
                                                                        "Relief Distribution",
                                                                        "Security and Crowd Control",
                                                                        "Damage Assessment"
                                                                    ]
                                                    },
                                      "training_received":  {
                                                                "label":  "Training Received",
                                                                "type":  "text"
                                                            },
                                      "latest_training_date":  {
                                                                   "label":  "Latest Training Date",
                                                                   "type":  "date"
                                                               },
                                      "availability_status":  {
                                                                  "label":  "Availability",
                                                                  "type":  "select",
                                                                  "options":  [
                                                                                  "Available",
                                                                                  "On Duty",
                                                                                  "Unavailable"
                                                                              ]
                                                              },
                                      "remarks":  {
                                                      "label":  "Remarks",
                                                      "type":  "textarea"
                                                  }
                                  },
                       "key":  "responders",
                       "collection":  "responders",
                       "barangayScoped":  true
                   },
    "trainings":  {
                      "title":  "Trainings and Disaster Drills",
                      "roles":  [
                                    "super_admin",
                                    "mdrrmo_admin",
                                    "evaluator",
                                    "barangay_officer"
                                ],
                      "columns":  {
                                      "activity_title":  "Activity",
                                      "activity_type":  "Type",
                                      "barangay":  "Barangay",
                                      "activity_date":  "Date",
                                      "venue":  "Venue",
                                      "number_of_participants":  "Participants",
                                      "evaluation_result":  "Evaluation"
                                  },
                      "fields":  {
                                     "barangay_id":  {
                                                         "label":  "Barangay",
                                                         "type":  "reference",
                                                         "barangay_limited":  true,
                                                         "references":  {
                                                                            "collection":  "barangays",
                                                                            "labelField":  "name"
                                                                        },
                                                         "required":  true
                                                     },
                                     "activity_title":  {
                                                            "label":  "Activity Title",
                                                            "type":  "text"
                                                        },
                                     "activity_type":  {
                                                           "label":  "Type",
                                                           "type":  "select",
                                                           "options":  [
                                                                           "Earthquake Drill",
                                                                           "Flood Evacuation Drill",
                                                                           "Fire Drill",
                                                                           "First-Aid Training",
                                                                           "Preparedness Seminar",
                                                                           "Rescue Operation Training",
                                                                           "Communication Test"
                                                                       ]
                                                       },
                                     "activity_date":  {
                                                           "label":  "Date",
                                                           "type":  "date"
                                                       },
                                     "venue":  {
                                                   "label":  "Venue",
                                                   "type":  "text"
                                               },
                                     "number_of_participants":  {
                                                                    "label":  "Number of Participants",
                                                                    "type":  "number",
                                                                    "min":  0
                                                                },
                                     "facilitator":  {
                                                         "label":  "Facilitator",
                                                         "type":  "text"
                                                     },
                                     "description":  {
                                                         "label":  "Description",
                                                         "type":  "textarea"
                                                     },
                                     "evaluation_result":  {
                                                               "label":  "Evaluation Result",
                                                               "type":  "select",
                                                               "options":  [
                                                                               "Completed",
                                                                               "Needs Improvement",
                                                                               "Pending Validation"
                                                                           ]
                                                           },
                                     "remarks":  {
                                                     "label":  "Remarks",
                                                     "type":  "textarea"
                                                 }
                                 },
                      "key":  "trainings",
                      "collection":  "trainings",
                      "barangayScoped":  true
                  },
    "announcements":  {
                          "title":  "Announcements and Advisories",
                          "roles":  [
                                        "super_admin",
                                        "mdrrmo_admin"
                                    ],
                          "columns":  {
                                          "title":  "Title",
                                          "category":  "Category",
                                          "is_urgent":  "Urgent",
                                          "visibility":  "Visibility",
                                          "publish_date":  "Publish Date",
                                          "expiration_date":  "Expires",
                                          "status":  "Status"
                                      },
                          "fields":  {
                                         "title":  {
                                                       "label":  "Title",
                                                       "type":  "text",
                                                       "required":  true
                                                   },
                                         "category":  {
                                                          "label":  "Category",
                                                          "type":  "select",
                                                          "options":  [
                                                                          "General Announcement",
                                                                          "Weather Advisory",
                                                                          "Emergency Warning",
                                                                          "Evacuation Advisory",
                                                                          "Training Schedule",
                                                                          "Disaster Drill Schedule",
                                                                          "Relief Information",
                                                                          "Safety Reminder"
                                                                      ]
                                                      },
                                         "body":  {
                                                      "label":  "Advisory Content",
                                                      "type":  "textarea"
                                                  },
                                         "is_urgent":  {
                                                           "label":  "Urgent?",
                                                           "type":  "select",
                                                           "options":  [
                                                                           "No",
                                                                           "Yes"
                                                                       ]
                                                       },
                                         "visibility":  {
                                                            "label":  "Visibility",
                                                            "type":  "select",
                                                            "options":  [
                                                                            "Public",
                                                                            "Internal"
                                                                        ]
                                                        },
                                         "publish_date":  {
                                                              "label":  "Publish Date",
                                                              "type":  "date"
                                                          },
                                         "expiration_date":  {
                                                                 "label":  "Expiration Date",
                                                                 "type":  "date"
                                                             },
                                         "status":  {
                                                        "label":  "Status",
                                                        "type":  "select",
                                                        "options":  [
                                                                        "Published",
                                                                        "Draft",
                                                                        "Archived"
                                                                    ]
                                                    }
                                     },
                          "key":  "announcements",
                          "collection":  "announcements",
                          "barangayScoped":  false
                      },
    "routes":  {
                   "title":  "Evacuation Routes and Assembly Areas",
                   "roles":  [
                                 "super_admin",
                                 "mdrrmo_admin",
                                 "evaluator",
                                 "barangay_officer"
                             ],
                   "columns":  {
                                   "barangay":  "Barangay",
                                   "route_name":  "Route Name",
                                   "assembly_area":  "Assembly Area",
                                   "route_description":  "Description",
                                   "validation_status":  "Validation"
                               },
                   "fields":  {
                                  "barangay_id":  {
                                                      "label":  "Barangay",
                                                      "type":  "reference",
                                                      "barangay_limited":  true,
                                                      "references":  {
                                                                         "collection":  "barangays",
                                                                         "labelField":  "name"
                                                                     },
                                                      "required":  true
                                                  },
                                  "route_name":  {
                                                     "label":  "Evacuation Route Name",
                                                     "type":  "text",
                                                     "required":  true
                                                 },
                                  "assembly_area":  {
                                                        "label":  "Safe Assembly Area",
                                                        "type":  "text"
                                                    },
                                  "route_description":  {
                                                            "label":  "Route Description",
                                                            "type":  "textarea"
                                                        },
                                  "map_file_path":  {
                                                        "label":  "Uploaded Map Reference / Path",
                                                        "type":  "text"
                                                    },
                                  "validation_status":  {
                                                            "label":  "Validation Status",
                                                            "type":  "select",
                                                            "options":  [
                                                                            "Pending",
                                                                            "Validated",
                                                                            "Rejected"
                                                                        ]
                                                        }
                              },
                   "key":  "routes",
                   "collection":  "evacuation_routes",
                   "barangayScoped":  true
               },
    "periods":  {
                    "title":  "Assessment Periods",
                    "roles":  [
                                  "super_admin",
                                  "mdrrmo_admin"
                              ],
                    "columns":  {
                                    "name":  "Period Name",
                                    "start_date":  "Start",
                                    "end_date":  "End",
                                    "is_active":  "Active",
                                    "remarks":  "Remarks"
                                },
                    "fields":  {
                                   "name":  {
                                                "label":  "Period Name",
                                                "type":  "text",
                                                "required":  true
                                            },
                                   "start_date":  {
                                                      "label":  "Start Date",
                                                      "type":  "date"
                                                  },
                                   "end_date":  {
                                                    "label":  "End Date",
                                                    "type":  "date"
                                                },
                                   "is_active":  {
                                                     "label":  "Active Period",
                                                     "type":  "select",
                                                     "options":  {
                                                                     "1":  "Yes",
                                                                     "0":  "No"
                                                                 }
                                                 },
                                   "remarks":  {
                                                   "label":  "Remarks",
                                                   "type":  "textarea"
                                               }
                               },
                    "key":  "periods",
                    "collection":  "assessment_periods",
                    "barangayScoped":  false
                },
    "hazard_types":  {
                         "title":  "Hazard Type Reference",
                         "roles":  [
                                       "super_admin",
                                       "mdrrmo_admin"
                                   ],
                         "columns":  {
                                         "name":  "Hazard Type",
                                         "description":  "Description",
                                         "is_active":  "Active"
                                     },
                         "fields":  {
                                        "name":  {
                                                     "label":  "Hazard Type",
                                                     "type":  "text",
                                                     "required":  true
                                                 },
                                        "description":  {
                                                            "label":  "Description",
                                                            "type":  "textarea"
                                                        },
                                        "preparedness_guide":  {
                                                                   "label":  "Preparedness Guide",
                                                                   "type":  "textarea"
                                                               },
                                        "is_active":  {
                                                          "label":  "Active",
                                                          "type":  "select",
                                                          "options":  {
                                                                          "1":  "Yes",
                                                                          "0":  "No"
                                                                      }
                                                      }
                                    },
                         "key":  "hazard_types",
                         "collection":  "hazard_types",
                         "barangayScoped":  false
                     },
    "equipment_categories":  {
                                 "title":  "Equipment Categories",
                                 "roles":  [
                                               "super_admin",
                                               "mdrrmo_admin"
                                           ],
                                 "columns":  {
                                                 "name":  "Category",
                                                 "description":  "Description"
                                             },
                                 "fields":  {
                                                "name":  {
                                                             "label":  "Category Name",
                                                             "type":  "text",
                                                             "required":  true
                                                         },
                                                "description":  {
                                                                    "label":  "Description",
                                                                    "type":  "textarea"
                                                                }
                                            },
                                 "key":  "equipment_categories",
                                 "collection":  "equipment_categories",
                                 "barangayScoped":  false
                             },
    "participants":  {
                         "title":  "Training Participants",
                         "roles":  [
                                       "super_admin",
                                       "mdrrmo_admin",
                                       "evaluator"
                                   ],
                         "columns":  {
                                         "activity_title":  "Activity",
                                         "full_name":  "Participant",
                                         "barangay":  "Barangay",
                                         "role_or_sector":  "Role / Sector",
                                         "attendance_status":  "Attendance"
                                     },
                         "fields":  {
                                        "training_id":  {
                                                            "label":  "Training / Drill",
                                                            "type":  "reference",
                                                            "references":  {
                                                                               "collection":  "trainings",
                                                                               "labelField":  "activity_title"
                                                                           },
                                                            "required":  true
                                                        },
                                        "full_name":  {
                                                          "label":  "Participant Name",
                                                          "type":  "text",
                                                          "required":  true
                                                      },
                                        "barangay_id":  {
                                                            "label":  "Barangay",
                                                            "type":  "reference",
                                                            "references":  {
                                                                               "collection":  "barangays",
                                                                               "labelField":  "name"
                                                                           },
                                                            "required":  true
                                                        },
                                        "role_or_sector":  {
                                                               "label":  "Role / Sector",
                                                               "type":  "text"
                                                           },
                                        "attendance_status":  {
                                                                  "label":  "Attendance",
                                                                  "type":  "select",
                                                                  "options":  [
                                                                                  "Present",
                                                                                  "Absent"
                                                                              ]
                                                              }
                                    },
                         "key":  "participants",
                         "collection":  "training_participants",
                         "barangayScoped":  true
                     },
    "contacts":  {
                     "title":  "Emergency Hotline Directory",
                     "roles":  [
                                   "super_admin",
                                   "mdrrmo_admin"
                               ],
                     "columns":  {
                                     "office_name":  "Office",
                                     "category":  "Category",
                                     "contact_person":  "Contact Person",
                                     "telephone_number":  "Telephone",
                                     "mobile_number":  "Mobile",
                                     "status":  "Status"
                                 },
                     "fields":  {
                                    "office_name":  {
                                                        "label":  "Office Name",
                                                        "type":  "text"
                                                    },
                                    "category":  {
                                                     "label":  "Category",
                                                     "type":  "select",
                                                     "options":  [
                                                                     "MDRRMO",
                                                                     "Barangay",
                                                                     "Police",
                                                                     "Fire",
                                                                     "Medical",
                                                                     "Hospital",
                                                                     "Municipal Office"
                                                                 ]
                                                 },
                                    "contact_person":  {
                                                           "label":  "Contact Person",
                                                           "type":  "text"
                                                       },
                                    "telephone_number":  {
                                                             "label":  "Telephone Number",
                                                             "type":  "text"
                                                         },
                                    "mobile_number":  {
                                                          "label":  "Mobile Number",
                                                          "type":  "text"
                                                      },
                                    "address":  {
                                                    "label":  "Address",
                                                    "type":  "text"
                                                },
                                    "status":  {
                                                   "label":  "Status",
                                                   "type":  "select",
                                                   "options":  [
                                                                   "Active",
                                                                   "Inactive"
                                                               ]
                                               }
                                },
                     "key":  "contacts",
                     "collection":  "emergency_contacts",
                     "barangayScoped":  false
                 }
};

const admins = ['super_admin', 'mdrrmo_admin'];
const allRoles = [...admins, 'evaluator', 'barangay_officer'];
const field = (label, type = 'text', extra = {}) => ({label, type, ...extra});
const ref = (label, collection, labelField = 'name', extra = {}) => field(label, 'reference', {references: {collection, labelField}, required: true, ...extra});
const numeric = (label, extra = {}) => field(label, 'number', {min: 0, ...extra});
const active = label => field(label, 'select', {options: {'1': 'Active', '0': 'Archived'}});

Object.assign(modules, {
  categories: {
    key: 'categories', title: 'Assessment Categories', collection: 'assessment_categories', roles: admins, barangayScoped: false,
    columns: {name: 'Category', description: 'Description', display_order: 'Order'},
    fields: {name: field('Category name', 'text', {required: true}), description: field('Description', 'textarea'), display_order: numeric('Display order')},
  },
  questions: {
    key: 'questions', title: 'Assessment Questions', collection: 'assessment_questions', roles: admins, barangayScoped: false,
    columns: {category_id: 'Category', indicator: 'Indicator', weight: 'Weight', max_score: 'Maximum score', is_active: 'Active'},
    fields: {category_id: ref('Category', 'assessment_categories'), indicator: field('Indicator', 'textarea', {required: true}), guidance: field('Scoring guidance', 'textarea'), weight: numeric('Weight', {required: true, min: 0.01, max: 100, step: 0.01}), max_score: numeric('Maximum score', {required: true, min: 1, max: 100}), display_order: numeric('Display order'), is_active: active('Status')},
  },
  documents: {
    key: 'documents', title: 'Document Repository', collection: 'documents', roles: allRoles, barangayScoped: true,
    columns: {title: 'Title', barangay_id: 'Barangay', category: 'Category', confidentiality: 'Access', validation_status: 'Validation'},
    fields: {title: field('Document title', 'text', {required: true}), barangay_id: ref('Barangay', 'barangays', 'name', {barangay_limited: true}), category: field('Category', 'text', {required: true}), file_url: field('Secure document URL', 'url', {required: true}), confidentiality: field('Access', 'select', {options: ['Internal', 'Restricted', 'Public']}), validation_status: field('Validation', 'select', {options: ['Pending', 'Validated', 'Rejected']})},
  },
});

// Display columns use stored keys so no SQL JOIN aliases leak into Firestore.
const aliases = {barangay: 'barangay_id', period: 'assessment_period_id', hazard_type: 'hazard_type_id', incident_type: 'hazard_type_id', equipment_category: 'equipment_category_id', activity_title: 'training_id'};
for (const module of Object.values(modules)) {
  module.columns = Object.fromEntries(Object.entries(module.columns).map(([key, label]) => [!module.fields[key] && module.fields[aliases[key]] ? aliases[key] : key, label]));
  for (const [name, value] of Object.entries(module.fields)) {
    if (value.type === 'select' && !Array.isArray(value.options)) value.options = Object.entries(value.options).map(([value, label]) => ({value, label}));
    if (value.type === 'number' && !['latitude', 'longitude', 'weight'].includes(name)) value.step ??= 1;
    if (value.type === 'select') value.default ??= typeof value.options?.[0] === 'object' ? value.options[0]?.value : value.options?.[0];
    value.maxLength ??= value.type === 'textarea' ? 20000 : value.type === 'url' ? 2048 : 500;
  }
}

export const moduleByCollection = Object.fromEntries(Object.values(modules).map(module => [module.collection, module]));
