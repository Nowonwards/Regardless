import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  FeaturesSection,
  HeroSection,
  IdeateSection,
  LandingFooter,
  LandingLogo,
  LandingNav,
  PipelineSection,
  SlidesSection,
  TickerStrip,
} from '@/components/landing';

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('Landing Page Components', () => {
  describe('LandingLogo', () => {
    it('renders the Regardless wordmark and accessible home link', () => {
      // Arrange & Act
      render(<LandingLogo />);

      // Assert
      expect(screen.getByText('Regardless')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /regardless home/i })).toBeInTheDocument();
    });
  });

  describe('LandingNav', () => {
    it('renders navigation links, theme toggle, mobile menu drawer, and Open Studio CTA', () => {
      // Arrange & Act
      renderWithTheme(<LandingNav loginHref="/sign-in" />);

      // Assert
      expect(screen.getByRole('link', { name: /^ideate$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^slide engine$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^capabilities$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^pipeline$/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /toggle color theme/i })).toBeInTheDocument();
      const studioCta = screen.getByRole('link', { name: /open studio/i });
      expect(studioCta).toHaveAttribute('href', '/sign-in');

      // Mobile drawer opens cleanly
      fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
      expect(screen.getAllByRole('link', { name: /^pipeline$/i })).toHaveLength(2);
    });
  });

  describe('HeroSection', () => {
    it('renders headline, unified CTA, and interactive carousel controls', () => {
      // Arrange & Act
      render(<HeroSection loginHref="/sign-in" />);

      // Assert
      expect(screen.getByText('Ideas in.')).toBeInTheDocument();
      expect(screen.getByText('Posts out.')).toBeInTheDocument();
      expect(screen.getByText('Regardless.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /open studio/i })).toHaveAttribute(
        'href',
        '/sign-in'
      );
      expect(screen.getByText('1 / 4')).toBeInTheDocument();

      // Advance slide and switch platform format
      fireEvent.click(screen.getByRole('button', { name: /next slide/i }));
      expect(screen.getByText('2 / 4')).toBeInTheDocument();
      expect(screen.getByText('60%')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /pinterest/i }));
      expect(screen.getByText('2:3 Pin')).toBeInTheDocument();
    });
  });

  describe('TickerStrip', () => {
    it('renders all four core capability ledger items', () => {
      // Arrange & Act
      render(<TickerStrip />);

      // Assert
      expect(screen.getByText(/live tech news/i)).toBeInTheDocument();
      expect(screen.getByText(/multi-slide drafts/i)).toBeInTheDocument();
      expect(screen.getByText(/schedule or publish now/i)).toBeInTheDocument();
      expect(screen.getByText(/full post history/i)).toBeInTheDocument();
    });
  });

  describe('IdeateSection', () => {
    it('switches topic beats, toggles angle checkboxes, and handles empty selection state', () => {
      // Arrange & Act
      render(<IdeateSection />);

      // Assert initial state
      expect(screen.getByText('Start with a chat, not a blank page.')).toBeInTheDocument();
      expect(screen.getByText('2 angles selected')).toBeInTheDocument();

      // Uncheck both selected angles to verify empty state
      fireEvent.click(screen.getByRole('button', { name: /why small models are winning/i }));
      fireEvent.click(screen.getByRole('button', { name: /hidden compute cost of agents/i }));
      expect(
        screen.getByText(/select at least one angle above to generate drafts/i)
      ).toBeInTheDocument();

      // Switch topic beat
      fireEvent.click(screen.getByRole('button', { name: /cloud & infra/i }));
      expect(screen.getByText(/moving read-heavy apis back to sqlite/i)).toBeInTheDocument();
    });
  });

  describe('SlidesSection', () => {
    it('renders three live layout archetypes and switches Brand DNA profiles', () => {
      // Arrange & Act
      render(<SlidesSection />);

      // Assert
      expect(screen.getByText('Slide Engine')).toBeInTheDocument();
      expect(screen.getByText('Keynote Hero')).toBeInTheDocument();
      expect(screen.getByText('Metric Spotlight')).toBeInTheDocument();
      expect(screen.getByText('Bento Grid')).toBeInTheDocument();

      const editorialBtn = screen.getByRole('button', { name: /editorial memo/i });
      fireEvent.click(editorialBtn);
      expect(editorialBtn).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('FeaturesSection', () => {
    it('renders the five-cell bento capabilities including Regardless MCP Server', () => {
      // Arrange & Act
      render(<FeaturesSection />);

      // Assert
      expect(screen.getByText('Regardless MCP Server')).toBeInTheDocument();
      expect(screen.getByText('mcp.approve_post')).toBeInTheDocument();
      expect(screen.getByText('Visual editorial calendar')).toBeInTheDocument();
      expect(screen.getByText('30fps reels and manual studio')).toBeInTheDocument();
      expect(screen.getByText('Native OAuth and post analytics')).toBeInTheDocument();
    });
  });

  describe('PipelineSection', () => {
    it('renders the 7 stages and updates the inspector readout on selection', () => {
      // Arrange & Act
      render(<PipelineSection />);

      // Assert
      expect(screen.getByRole('button', { name: /ideas/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /selected/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /drafted/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /in revision/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /approved/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /scheduled/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /posted/i })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /posted/i }));
      expect(screen.getByText('/history')).toBeInTheDocument();
    });
  });

  describe('Copy quality', () => {
    it('contains zero em-dashes or en-dashes across the entire rendered landing page', () => {
      // Arrange & Act
      const { container } = renderWithTheme(
        <>
          <LandingNav loginHref="/sign-in" />
          <HeroSection loginHref="/sign-in" />
          <TickerStrip />
          <IdeateSection />
          <SlidesSection />
          <FeaturesSection />
          <PipelineSection />
          <LandingFooter loginHref="/sign-in" />
        </>
      );

      // Assert
      const text = container.textContent || '';
      expect(text).not.toMatch(/[—–]/);
    });
  });
});
