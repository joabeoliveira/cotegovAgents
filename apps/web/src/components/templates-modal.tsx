"use client";

import { FormEvent, MouseEvent, useEffect, useState } from "react";
import { BotId } from "@/lib/bots-data";
import {
  PUBLIC_TEMPLATES,
  PublicTemplate,
  TEMPLATE_CATEGORY_GROUPS,
  TemplateCategoryGroup,
  buildTemplatePrompt,
} from "@/lib/public-templates";
import styles from "./templates-modal.module.css";

interface TemplatesModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitTemplate: (botId: BotId, prompt: string) => void;
}

export function TemplatesModal({
  open,
  onClose,
  onSubmitTemplate,
}: TemplatesModalProps) {
  const [selectedCategory, setSelectedCategory] =
    useState<TemplateCategoryGroup>("Todos");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    PUBLIC_TEMPLATES[0].id
  );
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filteredTemplates =
    selectedCategory === "Todos"
      ? PUBLIC_TEMPLATES
      : PUBLIC_TEMPLATES.filter((t) => t.categoryGroup === selectedCategory);

  const activeTemplate: PublicTemplate =
    filteredTemplates.find((t) => t.id === selectedTemplateId) ??
    filteredTemplates[0] ??
    PUBLIC_TEMPLATES[0];

  function handleSelectCategory(group: TemplateCategoryGroup) {
    setSelectedCategory(group);
    const nextList =
      group === "Todos"
        ? PUBLIC_TEMPLATES
        : PUBLIC_TEMPLATES.filter((t) => t.categoryGroup === group);
    if (nextList.length > 0 && !nextList.some((t) => t.id === selectedTemplateId)) {
      setSelectedTemplateId(nextList[0].id);
      setFieldValues({});
    }
  }

  function handleSelectTemplate(templateId: string) {
    if (templateId === selectedTemplateId) return;
    setSelectedTemplateId(templateId);
    setFieldValues({});
  }

  function handleFieldChange(key: string, value: string) {
    setFieldValues((prev) => ({
      ...prev,
      [key]: value,
    }));
  }

  function handleBackdropClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      onClose();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = buildTemplatePrompt(activeTemplate, fieldValues);
    setFieldValues({});
    onSubmitTemplate(activeTemplate.botId, prompt);
    onClose();
  }

  return (
    <div
      aria-labelledby="public-templates-modal-title"
      aria-modal="true"
      className={styles.backdrop}
      onClick={handleBackdropClick}
      role="dialog"
    >
      <div className={styles.modal}>
        <header className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <span className={styles.headerEyebrow}>
              <span aria-hidden="true">📄</span>
              Biblioteca Pública · Lei nº 14.133/2021
            </span>
            <h2 className={styles.headerTitle} id="public-templates-modal-title">
              Modelos Oficiais de Minutas Preparatórias
            </h2>
            <p className={styles.headerSubtitle}>
              Preencha os 3 campos rápidos para gerar uma minuta estruturada (Nível A0) pronta para revisão humana e exportação em .docx.
            </p>
          </div>

          <button
            aria-label="Fechar biblioteca de modelos"
            className={styles.closeBtn}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        <div
          aria-label="Filtrar modelos por categoria"
          className={styles.filterBar}
          role="group"
        >
          {TEMPLATE_CATEGORY_GROUPS.map((group) => {
            const isActive = group === selectedCategory;
            return (
              <button
                aria-pressed={isActive}
                className={`${styles.filterPill} ${
                  isActive ? styles.filterPillActive : ""
                }`}
                key={group}
                onClick={() => handleSelectCategory(group)}
                type="button"
              >
                {group}
              </button>
            );
          })}
        </div>

        <div className={styles.body}>
          <div aria-label="Lista de modelos oficiais" className={styles.listPane}>
            {filteredTemplates.map((template) => {
              const isSelected = template.id === activeTemplate.id;
              return (
                <button
                  aria-pressed={isSelected}
                  className={`${styles.templateCard} ${
                    isSelected ? styles.templateCardActive : ""
                  }`}
                  key={template.id}
                  onClick={() => handleSelectTemplate(template.id)}
                  type="button"
                >
                  <div className={styles.cardTopRow}>
                    <span className={styles.codeBadge}>{template.shortCode}</span>
                    <span className={styles.categoryTag}>{template.category}</span>
                  </div>
                  <h3 className={styles.cardTitle}>{template.title}</h3>
                  <p className={styles.cardDescription}>{template.description}</p>
                  <div className={styles.cardMeta}>
                    <span>Agente: {template.botLabel}</span>
                    <span>{template.fields.length} campos rápidos</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className={styles.formPane}>
            <div className={styles.selectedHeader}>
              <div className={styles.selectedBadges}>
                <span className={styles.codeBadge}>{activeTemplate.shortCode}</span>
                <span className={styles.botPill}>
                  Destino: {activeTemplate.botLabel}
                </span>
                <span className={styles.legalPill}>
                  {activeTemplate.legalBasis}
                </span>
              </div>
              <h3 className={styles.selectedTitle}>{activeTemplate.title}</h3>
              <p className={styles.selectedDesc}>{activeTemplate.description}</p>
            </div>

            <form className={styles.form} onSubmit={handleSubmit}>
              {activeTemplate.fields.map((field) => {
                const inputId = `template-field-${activeTemplate.id}-${field.key}`;
                return (
                  <div className={styles.fieldGroup} key={field.key}>
                    <label className={styles.fieldLabel} htmlFor={inputId}>
                      <span>{field.label}</span>
                      {!field.required ? (
                        <span className={styles.optionalHint}>(opcional)</span>
                      ) : null}
                    </label>
                    <input
                      className={styles.fieldInput}
                      id={inputId}
                      onChange={(e) => handleFieldChange(field.key, e.target.value)}
                      placeholder={field.placeholder}
                      required={field.required}
                      type="text"
                      value={fieldValues[field.key] ?? ""}
                    />
                  </div>
                );
              })}

              <div className={styles.sectionsPreview}>
                <span className={styles.sectionsTitle}>
                  Estrutura da minuta gerada
                </span>
                <ol className={styles.sectionsList}>
                  {activeTemplate.sections.map((section) => (
                    <li key={section}>{section}</li>
                  ))}
                </ol>
              </div>

              <p className={styles.governanceNote}>
                <strong>Governança Nível A0:</strong> o agente gera apenas minuta preparatória com citações normativas e campos pendentes sinalizados. Revisão técnica e jurídica humana obrigatória antes de formalizar.
              </p>

              <div className={styles.formActions}>
                <button
                  className={styles.cancelBtn}
                  onClick={onClose}
                  type="button"
                >
                  Cancelar
                </button>
                <button className={styles.submitBtn} type="submit">
                  <span>Gerar minuta no chat</span>
                  <span aria-hidden="true">↗</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
